# Recruitment Intelligence API (development prototype)

All routes use the global prefix `/api/v1`.

## Screen a candidate

`POST /api/v1/recruitment/candidates/screen`

Example JSON body:

```json
{
  "organisationId": "demo-company",
  "roleTitle": "Full-stack MERN Developer",
  "jobDescription": "We need a developer with JavaScript, TypeScript, React, Node.js, Express, MongoDB, REST API and Git experience. The role includes building and maintaining web applications.",
  "candidateName": "Alex Morgan",
  "candidateEmail": "alex@example.com",
  "cvText": "Full-stack developer. Skills: JavaScript, TypeScript, React, Node.js, Express, MongoDB, REST API, Git. Built and maintained web applications for three years."
}
```

The response contains matched and missing skills, text evidence snippets, experience-related lines, a transparent skills-overlap score, a review label, and limitations.

## List screening results

`GET /api/v1/recruitment/candidates?organisationId=demo-company`

## Get one screening result

`GET /api/v1/recruitment/candidates/{screeningId}?organisationId=demo-company`

## Prototype boundaries and responsible use

- This is deterministic keyword matching, not a live AI model, CV parser, or validated hiring assessment.
- The score only measures overlap between skill terms in the CV text and job description. It is not a candidate-quality score and must not be used as an automatic hiring or rejection decision.
- Human review is always required. Reviewers should inspect the original CV and the cited evidence.
- Do not use protected or sensitive personal characteristics, photographs, age, gender, ethnicity, disability, religion, family status, or inferred proxies to screen candidates.
- CV text and results are held in memory and disappear when the API restarts. Use encrypted persistent storage and retention/deletion controls before real use.
- The endpoint currently trusts a caller-supplied organisation ID. Add authentication, authorization, tenant isolation, audit logging, and rate limiting before deployment. Do not submit real candidate personal data to this prototype.
- PDF/DOCX extraction, semantic matching, structured model-assisted summaries, recruiter review UI, and integrations are future work.
