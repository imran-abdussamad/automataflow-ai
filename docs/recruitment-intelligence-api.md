# Recruitment Intelligence API (development prototype)

All routes use the global prefix `/api/v1`.

## Screen a candidate

`POST /api/v1/recruitment/candidates/screen`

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

The response contains matching and missing skill terms, CV evidence snippets, experience-related lines, a transparent skills-overlap indicator, and a pending human-review status.

## List and retrieve candidates

- `GET /api/v1/recruitment/candidates?organisationId=demo-company`
- `GET /api/v1/recruitment/candidates/{screeningId}?organisationId=demo-company`

## Record a recruiter review

`POST /api/v1/recruitment/candidates/{screeningId}/review`

```json
{
  "organisationId": "demo-company",
  "outcome": "advance",
  "reviewerNote": "Reviewed the original CV and verified the relevant project evidence."
}
```

Allowed human-entered outcomes are `advance`, `hold`, and `close`. The endpoint records a human decision; it does not make or send a hiring decision. A screening record can only be reviewed once in this prototype.

## Prototype boundaries and responsible use

- This is deterministic keyword matching, not a live AI model, PDF/DOCX parser, or validated hiring assessment.
- The skills overlap indicator is not a candidate-quality score and must not be used for automatic rejection or selection.
- Human reviewers must inspect the original CV and evidence. Do not use protected or sensitive personal characteristics or inferred proxies.
- Candidate records are held in memory and disappear when the API restarts. Use encrypted persistent storage, retention/deletion controls, and audit trails before real use.
- Endpoints currently trust a caller-supplied organisation ID. Add authentication, authorization, and tenant isolation before deployment. Do not submit real candidate personal data to this prototype.
- File parsing, semantic matching, model-assisted summaries, recruiter UI, and integrations remain future work.
