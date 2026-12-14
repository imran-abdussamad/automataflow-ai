import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CandidateScreeningInput, CandidateScreeningResult, RecruiterOutcome } from './recruitment.types';

const SKILL_TERMS = [
  'javascript', 'typescript', 'react', 'next.js', 'node.js', 'nestjs', 'express',
  'mongodb', 'postgresql', 'sql', 'python', 'java', 'c#', 'php', 'react native',
  'html', 'css', 'tailwind', 'rest api', 'graphql', 'git', 'docker', 'aws',
  'azure', 'gcp', 'n8n', 'make.com', 'zapier', 'openai', 'langchain',
  'prompt engineering', 'machine learning', 'data analysis', 'figma',
].map((skill) => {
  // Keep punctuation in names like C# and Node.js, and allow wrapped phrases.
  const term = skill.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return { skill, pattern: new RegExp('(?<![\\p{L}\\p{N}_])' + term + '(?![\\p{L}\\p{N}_])', 'iu') };
});

@Injectable()
export class RecruitmentScreeningService {
  // Prototype-only in-memory store. Persist and protect records before real use.
  private readonly results = new Map<string, CandidateScreeningResult>();

  screen(input: CandidateScreeningInput): CandidateScreeningResult {
    const matchedSkills: string[] = [];
    const missingSkills: string[] = [];
    const evidence: string[] = [];
    for (const { skill, pattern } of SKILL_TERMS) {
      if (!pattern.test(input.jobDescription)) continue;
      const match = pattern.exec(input.cvText);
      if (!match) {
        missingSkills.push(skill);
        continue;
      }
      matchedSkills.push(skill);
      const start = Math.max(0, match.index - 90);
      const end = match.index + match[0].length + 110;
      evidence.push(input.cvText.slice(start, end).replace(/\s+/g, ' ').trim());
    }
    const requiredCount = matchedSkills.length + missingSkills.length;
    const experienceSignals = input.cvText.split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /\b(19|20)\d{2}\b|\b(years? of experience|experience)\b/i.test(line))
      .slice(0, 8);

    const matchScore = requiredCount === 0 ? 0 : Math.round((matchedSkills.length / requiredCount) * 100);
    const recommendation = matchedSkills.length === 0
      ? 'needs_manual_review'
      : matchScore >= 70 ? 'strong_match' : 'potential_match';

    const result: CandidateScreeningResult = {
      screeningId: randomUUID(), organisationId: input.organisationId,
      roleTitle: input.roleTitle, candidateName: input.candidateName, candidateEmail: input.candidateEmail,
      matchedSkills, missingSkills, evidence, experienceSignals, matchScore, recommendation,
      humanReviewRequired: true, reviewStatus: 'pending',
      limitations: [
        'Deterministic keyword matching only; not a live AI model or validated hiring assessment.',
        'The score measures overlap with listed skills, not candidate quality or predicted job performance.',
        'Experience snippets are not independently verified.',
        'No interview, hiring, or rejection decision is made by this system.',
        'Protected or sensitive personal characteristics must not be used in screening.',
      ],
      createdAt: new Date().toISOString(),
    };
    this.results.set(result.screeningId, result);
    return result;
  }

  list(organisationId: string): CandidateScreeningResult[] {
    return [...this.results.values()].filter((item) => item.organisationId === organisationId);
  }

  get(screeningId: string, organisationId: string): CandidateScreeningResult {
    const result = this.results.get(screeningId);
    if (!result || result.organisationId !== organisationId) throw new NotFoundException('Screening result not found');
    return result;
  }

  review(screeningId: string, organisationId: string, outcome: RecruiterOutcome, reviewerNote?: string): CandidateScreeningResult {
    const result = this.get(screeningId, organisationId);
    if (result.reviewStatus === 'reviewed') throw new ConflictException('This candidate has already been reviewed');
    const updated: CandidateScreeningResult = {
      ...result, reviewStatus: 'reviewed', recruiterOutcome: outcome,
      reviewerNote, reviewedAt: new Date().toISOString(),
    };
    this.results.set(screeningId, updated);
    return updated;
  }
}
