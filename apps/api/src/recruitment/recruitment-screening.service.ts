import { Injectable } from '@nestjs/common';
import { CandidateScreeningInput, CandidateScreeningResult } from './recruitment.types';

const SKILL_TERMS = [
  'javascript', 'typescript', 'react', 'next.js', 'node.js', 'nestjs', 'express',
  'mongodb', 'postgresql', 'sql', 'python', 'java', 'c#', 'php', 'react native',
  'html', 'css', 'tailwind', 'rest api', 'graphql', 'git', 'docker', 'aws',
  'azure', 'gcp', 'n8n', 'make.com', 'zapier', 'openai', 'langchain',
  'prompt engineering', 'machine learning', 'data analysis', 'figma',
];

@Injectable()
export class RecruitmentScreeningService {
  // Development prototype only: results are not persisted and disappear on restart.
  private readonly results = new Map<string, CandidateScreeningResult>();

  screen(input: CandidateScreeningInput): CandidateScreeningResult {
    const cv = input.cvText.toLowerCase();
    const role = input.jobDescription.toLowerCase();
    const matchedSkills = SKILL_TERMS.filter((skill) => cv.includes(skill) && role.includes(skill));
    const requiredSkills = SKILL_TERMS.filter((skill) => role.includes(skill));
    const missingSkills = requiredSkills.filter((skill) => !cv.includes(skill));
    const evidence = matchedSkills.map((skill) => {
      const index = cv.indexOf(skill);
      const start = Math.max(0, index - 90);
      const end = Math.min(input.cvText.length, index + skill.length + 110);
      return input.cvText.slice(start, end).replace(/\\s+/g, ' ').trim();
    });
    const experienceSignals = input.cvText.split(/\\r?\\n/)
      .map((line) => line.trim())
      .filter((line) => /\\b(19|20)\\d{2}\\b|\\b(years? of experience|experience)\\b/i.test(line))
      .slice(0, 8);

    // Transparent skills-only heuristic. This is not a prediction of job performance.
    const matchScore = requiredSkills.length === 0
      ? 0
      : Math.round((matchedSkills.length / requiredSkills.length) * 100);
    const recommendation = requiredSkills.length === 0 || matchedSkills.length === 0
      ? 'needs_manual_review'
      : matchScore >= 70 ? 'strong_match' : 'potential_match';

    const result: CandidateScreeningResult = {
      screeningId: crypto.randomUUID(),
      organisationId: input.organisationId,
      roleTitle: input.roleTitle,
      candidateName: input.candidateName,
      candidateEmail: input.candidateEmail,
      matchedSkills,
      missingSkills,
      evidence,
      experienceSignals,
      matchScore,
      recommendation,
      humanReviewRequired: true,
      limitations: [
        'This is a deterministic keyword-matching prototype, not an AI model or a validated hiring assessment.',
        'The score measures overlap with skills named in the job description; it does not measure candidate quality or predict job performance.',
        'Experience signals are extracted as text snippets and are not independently verified.',
        'No decision to reject, rank out, interview, or hire a person should be made automatically.',
        'The system must not use protected or sensitive personal characteristics in screening.',
      ],
      createdAt: new Date().toISOString(),
    };
    this.results.set(result.screeningId, result);
    return result;
  }

  list(organisationId: string): CandidateScreeningResult[] {
    return [...this.results.values()].filter((item) => item.organisationId === organisationId);
  }

  get(screeningId: string, organisationId: string): CandidateScreeningResult | undefined {
    const result = this.results.get(screeningId);
    return result?.organisationId === organisationId ? result : undefined;
  }
}
