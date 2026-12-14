// From apps/api run pnpm build && node --test test/recruitment.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConflictException, NotFoundException } = require('@nestjs/common');
const { RecruitmentScreeningService } = require('../dist/recruitment/recruitment-screening.service');

function screen(jobDescription, cvText, service = new RecruitmentScreeningService()) {
  return service.screen({
    organisationId: 'demo', candidateName: 'Sample', candidateEmail: 'sample@example.org',
    roleTitle: 'Developer', jobDescription, cvText,
  });
}

test('embedded names do not inflate overlap', () => {
  const result = screen('Java, SQL, Git and CSS', 'JavaScript, PostgreSQL, digital and SCSS');
  assert.deepEqual(result.matchedSkills, []);
  assert.deepEqual(result.missingSkills, ['sql', 'java', 'css', 'git']);
  assert.equal(result.matchScore, 0);
  assert.equal(result.recommendation, 'needs_manual_review');
});

test('role terms use the same boundaries as CV terms', () => {
  const result = screen('JavaScript and PostgreSQL', 'JavaScript and SQL');
  assert.deepEqual(result.matchedSkills, ['javascript']);
  assert.deepEqual(result.missingSkills, ['postgresql']);
  assert.equal(result.matchScore, 50);
});

test('punctuation is literal and wrapped phrases retain readable evidence', () => {
  const result = screen('C#, Node.js, Next.js and REST API', 'C# / NODE.JS / NextXjs / REST\n  API');
  assert.deepEqual(result.matchedSkills, ['node.js', 'c#', 'rest api']);
  assert.deepEqual(result.missingSkills, ['next.js']);
  assert.equal(result.evidence.length, 3);
  assert.equal(result.evidence[2], 'C# / NODE.JS / NextXjs / REST API');
});

test('experience signals preserve individual lines and respect the limit', () => {
  const cv = 'Introduction\r\nExperience\r\n  2020 Developer  \nRef 120201\nOther';
  assert.deepEqual(screen('Developer', cv).experienceSignals, ['Experience', '2020 Developer']);
  assert.equal(screen('Developer', '2021 Developer\n'.repeat(10)).experienceSignals.length, 8);
});

test('a full match still requires a single review in the same organisation', () => {
  const service = new RecruitmentScreeningService();
  const result = screen('Docker', 'Docker', service);
  assert.equal(result.matchScore, 100);
  assert.equal(result.humanReviewRequired, true);
  assert.equal(result.reviewStatus, 'pending');
  const id = result.screeningId;
  assert.deepEqual(service.list('other'), []);
  assert.throws(() => service.review(id, 'other', 'close'), NotFoundException);
  service.review(id, 'demo', 'hold');
  assert.throws(() => service.review(id, 'demo', 'advance'), ConflictException);
  assert.equal(service.get(id, 'demo').recruiterOutcome, 'hold');
});
