export interface CandidateScreeningInput {
  organisationId: string;
  roleTitle: string;
  jobDescription: string;
  candidateName: string;
  candidateEmail: string;
  cvText: string;
}

export interface CandidateScreeningResult {
  screeningId: string;
  organisationId: string;
  roleTitle: string;
  candidateName: string;
  candidateEmail: string;
  matchedSkills: string[];
  missingSkills: string[];
  evidence: string[];
  experienceSignals: string[];
  matchScore: number;
  recommendation: 'strong_match' | 'potential_match' | 'needs_manual_review';
  humanReviewRequired: true;
  limitations: string[];
  createdAt: string;
}
