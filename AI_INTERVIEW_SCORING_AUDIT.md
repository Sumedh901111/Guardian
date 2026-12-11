# Guardian AI Interview Scoring Audit

## Scope and verification boundary

This audit traced the repository scoring path, made targeted scoring changes, and ran the focused service tests and frontend build. It did not call Groq, MongoDB, or Redis, and it did not use a stored interview record. The reported interview values and answer below came from the supplied incident description; no provider response or persisted document was available to reproduce the historic `12` or `48` values.

Code inspection and unit tests verify deterministic application logic. They do not establish that model scores are accurate, unbiased, or consistent across repeated live evaluations. The 15 answer cases are transparent human-review target bands, not measured AI output or ground truth.

## Finding: why the report showed 12 while the answer showed 48

Before the change, the feedback agent parsed an LLM response containing a question `score` and dimensions. Separately, the summary agent was prompted to generate `overallScore`. The controller persisted the feedback agent’s per-question score and the summary agent’s independently generated overall score. There was no backend calculation tying the two numbers together, so an overall score of 12 alongside a question score of 48 could occur without arithmetic consistency. The source does not show division by question count or frontend double normalization as the cause.

That is the implementation-level root cause: the two values had independent generators. The precise reason the model chose 12 for this particular historical session cannot be recovered without the original model response, complete dimension values, prompt version, and stored record. The frontend report displays the returned/stored `overallScore` and question `feedback.score`; it does not derive one from the other.

## Assessment of the reported answer

The supplied answer communicates both key ordering rules: last-in/first-out for a stack and first-in/first-out for a queue. It does not provide the requested real-world examples and contains malformed terminology and difficult phrasing. The transcript may reflect speech recognition, but that was not independently checked. The answer merits technical partial credit; missing examples and unclear delivery justify deductions in detail, clarity, and communication. A score of 48 is plausible as a conservative holistic judgment, but it cannot be verified as mathematically or dimensionally justified from the incident data provided. The old system did not define a calculation from dimensions to question score.

In the updated formula, the displayed known dimension ratings (relevance 60, clarity 40, communication 40) alone are insufficient to recreate the score: the other five dimensions and their original ratings are unavailable. No score was hardcoded to reproduce 48 or 12.

## Scoring policy now implemented

The feedback model returns eight independently rated dimensions on a 0–100 scale. The backend validates all required dimensions and feedback fields, rejects missing, non-finite, or out-of-range values, and ignores any model-supplied `score`.

| Dimension | Weight |
| --- | ---: |
| Correctness | 40% |
| Relevance | 20% |
| Clarity | 10% |
| Detail | 10% |
| Efficiency | 5% |
| Communication | 10% |
| Problem solving | 2.5% |
| Creativity | 2.5% |

**Question score** = nearest integer to the sum of each validated dimension multiplied by its weight. **Overall score** = nearest integer to the arithmetic mean of attempted question scores. Attempted questions with a missing score count as zero in the denominator; unanswered future questions are excluded. An empty or skipped answer receives deterministic zero feedback without an LLM call. A non-empty answer submitted at timeout or during early termination remains eligible for evaluation. Summary generation supplies narrative fields only; its score is ignored/not requested. The Mongoose schema also constrains stored scores and dimensions to 0–100.

This is an explicit, deterministic product policy introduced to remove the independent-score inconsistency. Early-end summaries now receive only the attempted question prefix. The weights are not empirically calibrated; review them against a human-labeled dataset before treating them as a validated interview rubric.

## Evaluation dataset

The 15 stack-vs-queue cases and their per-case expected ranges for correctness, relevance, clarity, communication, and overall score are in [stackQueueCases.js](backend/services/interview/evaluation/stackQueueCases.js). The dataset includes every requested answer category. Each rationale explains why the answer falls in its band. The bands provide a review envelope, not single-point labels. Long answers receive no automatic bonus; only relevant completeness and useful detail are rewarded. Grammar is separated from technical correctness in the prompt; it can affect clarity or communication when it impedes meaning.

## Files changed for this scoring task

- `backend/services/interview/utils/scoring.js` — score validation/calculation, summary validation, zero feedback, and answer-submission normalization.
- `backend/services/interview/utils/scoring.test.js` — deterministic scoring, aggregation, boundary, empty/skipped/early-end, schema, and report consistency tests.
- `backend/services/interview/evaluation/stackQueueCases.js` — 15 categorized rubric cases.
- `backend/services/interview/agents/feedback.agent.js` — validates model response and computes question score in backend.
- `backend/services/interview/agents/summary.agent.js` — validates narrative response and fixes error handling; does not supply score.
- `backend/services/interview/prompts/feedbackPrompt.js` — separates dimensions, partial credit, grammar, and example expectations.
- `backend/services/interview/prompts/summaryPrompt.js` — removes independently generated overall score.
- `backend/services/interview/controllers/interview.controller.js` — applies deterministic feedback for no-answer submissions and calculates the final score over attempted questions.
- `backend/services/interview/models/interview.model.js` — enforces persisted score ranges.
- `frontend/src/components/interview/Step2interview.jsx` — submits timeout, skip, and early-end state without fabricated answer text.
- `frontend/src/components/interview/Step3report.jsx` and `frontend/src/utils/interviewScore.js` — use the persisted API score fields consistently.

## Tests and build results

Commands were run from the repository workspace:

- `cd backend && node --test services/interview/utils/*.test.js` — **passed: 22 tests, 0 failed, 0 skipped**. This includes the existing monitoring sanitizer tests and the new scoring tests.
- `cd frontend && npm run build` — **passed**; Vite transformed 1,130 modules and produced the production bundle.
- `cd frontend && npm run lint` — **failed**; ESLint reported **49 errors and 3 warnings** across the frontend. Direct linting of the changed interview screens and helper also reports 9 errors and 3 warnings, including hook/state-effect diagnostics and unused React bindings in the interview screen. These remain unresolved and are not hidden with disabled rules. The full output should be reviewed before claiming the project is lint-clean.

No live Groq evaluation, browser interview, database persistence, Redis interaction, PDF/report download, or API integration test was performed. Those behaviors remain unverified in this task. No external service credentials or secrets were printed or used.

## Limitations and next steps

1. Add a human-labeled scoring set and evaluate model agreement, fairness, and repeatability before calibrating the weights or claiming AI scoring accuracy.
2. Capture a redacted test interview record and provider response in a test environment to compare live output against these expected bands.
3. Add controller integration tests with mocked Groq, MongoDB, and Redis to verify completion, persistence, and failure handling end to end.
4. Resolve the frontend ESLint errors and warnings in a separate targeted cleanup, particularly hook usage/effect dependencies in interview flow.
5. Confirm the historic incident by retrieving its persisted question dimensions and exact provider output, if those records are available.
