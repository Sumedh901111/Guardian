# Guardian AI Technical Audit

**Audit date:** 11 December 2026  
**Scope:** Read-only review of the repository at the audit date. I did not edit application source. The frontend build was run and writes to its ignored `dist/` output; `git status` remained clean afterward.

## Evidence classes and limits

- **Verified in source:** code, configuration, schema, and tests are present in the checked-out repository.
- **Newly executed:** command results from this audit (unit test, frontend build, frontend lint).
- **Historical/runtime:** logs, deployed behavior, database records, or provider response evidence. No such records were found in the repository. Local `.env` files exist, but their contents were not read or disclosed.
- A feature with a code path is not thereby proven to work in a deployed environment. No live services, database, Firebase, Redis, Groq, or Razorpay calls were made.

## A. Project Implementation Summary

Guardian AI is implemented as a React/Vite frontend and multiple Node.js/Express services behind an Express reverse proxy. The source includes Firebase Google sign-in, cookie sessions stored in Redis, MongoDB/Mongoose models, Groq-backed interview/resume/roadmap agents, interview history/report UI, a PDF resume upload path, a roadmap generator, browser-based monitoring, and billing code.

The requested technology claims are only partly verifiable:

| Claim | Audit finding |
|---|---|
| React, JavaScript, Vite | Verified in frontend package and source. The frontend build succeeds. |
| Tailwind CSS | Verified as a Vite plugin/dependency and CSS usage. |
| Redux | Verified: Redux Toolkit store and resume slice. |
| Node.js, Express, REST | Verified across gateway and service code. |
| API Gateway | An Express proxy gateway is implemented. No separate cloud/API Gateway configuration was found. |
| JWT | No application JWT issuance/validation path was found. Firebase ID token is verified at login; subsequent app session uses an HTTP-only cookie with Redis lookup. |
| MongoDB Atlas | Mongoose connection uses `MONGODB_URL`; Atlas itself and connectivity cannot be confirmed without runtime evidence. |
| Redis | ioredis session/cache use is implemented via `REDIS_URL`; successful connectivity is not evidenced. |
| Firebase Google Sign-In | Frontend Firebase package and Admin SDK token verification exist. Successful login is unverified. |
| Groq | LangChain `ChatGroq` clients exist in interview, resume, and roadmap services. Successful live inference is unverified. |
| MediaPipe | Frontend imports Face Landmarker and loads WASM/model assets from remote URLs. Runtime/browser behavior is unverified. |

## B. Implemented Features and Evidence

| Feature | Status | Implementation and evidence |
|---|---|---|
| Authentication and sessions | **Implemented; runtime unverified** | Firebase Admin verifies the submitted ID token; user is created/looked up in Mongo; a UUID session is stored in Redis for seven days and set as a secure, `SameSite=None`, HTTP-only cookie. Gateway middleware reads the cookie-backed Redis session. Firebase Admin imports a service account JSON that is tracked in this repository; its values are not reproduced here. See `backend/services/auth/controllers/auth.controller.js`, `backend/services/auth/configs/firebase.js`, `backend/gateway/middleware/isAuth.js`. No JWT flow found. |
| Technical and HR interviews | **Implemented; runtime unverified** | Start endpoint validates type/role, user ID, and requested count 1–15; graph selects HR or technical prompt and calls Groq. Interview document stores generated questions. See `backend/services/interview/{controllers/interview.controller.js,agents/interview.agent.js,prompts/}` and `frontend/src/components/interview/Step1setup.jsx`. The agent truncates excess questions but does not reject a response containing fewer than requested. |
| Answer submission/evaluation | **Implemented; runtime unverified** | Answer endpoint checks user ownership/status, saves answer, requests feedback from Groq, and requests a final summary/report on completion. Per-question feedback schema includes score, correctness, clarity, relevance, detail, efficiency, communication, problem-solving, creativity, feedback, improvements, and model answer. See `backend/services/interview/controllers/interview.controller.js`, `agents/feedback.agent.js`, `agents/summary.agent.js`, `models/interview.model.js`. No human-score validation exists. |
| Interview scoring | **Implemented as LLM-produced values; validity unverified** | UI displays overall and per-dimension scores; Mongoose fields persist them. No calibration, range enforcement, or comparison against human grades was found. See interview schema, prompts, `frontend/src/components/interview/Step3report.jsx`. |
| Resume upload and analysis | **Implemented; runtime unverified** | Multer accepts PDF MIME type up to 20 MB, writes a temporary file, `pdf-parse` extracts text, a Groq agent requests JSON fields, and Mongo stores extracted text plus parsed fields. Temporary file cleanup is attempted in `finally`; Redis caches the result. See `backend/services/resume/{middleware/multer.js,config/pdf.js,agents/resume.agent.js,controllers/resume.controller.js,models/resume.model.js}`. Only PDF is supported by the upload route. Extraction is text-based; scanned-image OCR was not found. |
| Extracted resume fields | **Prompt/schema capability, not accuracy-verified** | Name, email, phone, summary, skills, projects, education, experience, strengths, weaknesses, missing skills, suggested role, score, and recommendations are requested/stored. Values are generated by the LLM, not independently validated against labels. |
| Resume-aware questions | **Implemented; runtime unverified** | UI sends analyzed resume data and `useResume`; HR/technical prompts include selected resume attributes. See `frontend/src/components/interview/Step1setup.jsx`, `backend/services/interview/prompts/`. |
| Career Twin | **Not found as a distinct implementation** | No separately named twin/profile simulation or twin model/API was found. Resume-based roadmap personalization is present; it should not be described as a complete Career Twin without defining and implementing/evaluating that feature. |
| Skill-gap analysis and recommendations | **Partially implemented; runtime unverified** | Resume agent requests `missingSkills` and recommendations; roadmap prompt uses those fields when resume is enabled. These are LLM-generated and have no ground-truth evaluation. See `backend/services/resume/agents/resume.agent.js`, `backend/services/roadmap/agents/roadmap.agent.js`, `configs/roadmap.prompt.js`. |
| Personalized learning roadmap | **Implemented; runtime unverified** | Roadmap graph/agent requests a role/package plan and stores title, target package, duration, level, modules, and resource links. Resume fields may be included. See `backend/services/roadmap/`. |
| Speech and communication | **Partially implemented; browser-dependent** | Interview UI uses Web Speech Recognition for speech-to-text and Speech Synthesis for question playback, with typed-answer fallback. No acoustic/communication-quality model or measured speech evaluation is present; communication score is an LLM feedback field. See `frontend/src/components/interview/Step2interview.jsx`. |
| Camera presence/head direction | **Implemented as browser-side heuristics; end-to-end unverified** | `getUserMedia` plus MediaPipe Face Landmarker; face absence threshold 2.5 seconds; non-forward direction threshold 3.5 seconds; direction estimated from transformation matrix or landmark heuristics. Events are POSTed to backend. See `frontend/src/hooks/useInterviewMonitoring.js`. |
| Tab/window monitoring | **Implemented; browser behavior unverified** | `visibilitychange` logs a `tab_switch` when returning to the page; window `blur` sends a debounced `window_blur`. No evidence this identifies why the tab was hidden. |
| Paste monitoring | **Implemented for answer input; browser behavior unverified** | Paste handler prevents paste into the answer field, increments UI count, and sends a `paste` event. It does not detect pasting elsewhere in the browser/system. |
| Monitoring persistence | **Implemented with limits** | Backend validates event types/metadata, strips sensitive metadata keys, stores events and summary counts, and caps stored event-array length at 300. Counts can continue incrementing after event storage reaches the cap. See `backend/services/interview/utils/monitoring.js`, controller, and schema. |
| Interview reports | **Implemented; runtime unverified** | Completed interview is retrieved by owner and rendered with score, summary, strengths, weaknesses, recommendations, per-question feedback, and monitoring counters. See `frontend/src/pages/InterviewReport.jsx`, `Step3report.jsx`. |
| PDF download | **Partially implemented** | `react-to-print` invokes browser print UI with a document title; this is client-side print-to-PDF, not a server-generated PDF/report endpoint. Coin debit is called before printing. Browser download success was not tested. See `frontend/src/components/resume/DownloadBtn.jsx`. |
| Admin features | **Role field only; no admin feature verified** | User schema allows `admin`, and login hardcodes a particular email as admin. No admin UI or admin-only API route was found. Role is not included in the Redis session object shown in login. |
| Billing | **Partially implemented; critical path unverified** | Razorpay order and signature verification code plus billing model exist. In the verification catch block, code references `Payment.findOneAndUpdate`, although the imported model is `Billing`; this error path will itself throw. Successful purchase-to-credit fulfillment was not found in the shown verification flow. See `backend/services/billing/controllers/billing.controller.js`. |

## C. Actual Test Results

### Tests discovered and run

| Measure | Result |
|---|---:|
| Test files discovered | 1 |
| Test cases discovered | 4 |
| Test cases executed in this audit | 4 |
| Passed / failed / skipped | 4 / 0 / 0 |
| Pass percentage | 100% (4 of 4 cases in the discovered unit test file) |

The discovered test is `backend/services/interview/utils/monitoring.test.js`, executed with `node --test utils/monitoring.test.js` from the interview service. It checks invalid IDs, unknown event types, metadata filtering/sanitization, and event-to-counter mapping. There are no test scripts in the service package; the root backend test script is a placeholder that exits with an error. No frontend, integration, database, API collection, or end-to-end tests/reports were found. The 100% figure applies only to these four sanitizer unit cases, not overall product quality.

### Build and static analysis run

- `frontend`: `npm run build` **passed** using Vite 8.1.5; 1,129 modules transformed. This verifies bundling, not deployed operation.
- `frontend`: `npm run lint` **failed** with **49 errors and 3 warnings (52 diagnostics)**. Reported categories include unused imports/variables, calls to `useCoins` as if it were a React hook inside event handlers, a hook dependency/order issue, and React state-in-effect diagnostics.
- No backend build/test script beyond the placeholder was found. No historical CI/build/deployment logs were found.

## D. Interview Session Results

**Unavailable.** No database dump/export, interview fixture, API response capture, or application log containing session outcomes was present in the repository. No database connection was attempted. Therefore completed-session count, answered-question count, scores, successful feedback/report counts, and incomplete/error sessions are all **not measurable from the available evidence**. Do not use demo UI defaults or one score as accuracy evidence.

## E. API Performance Results

**No API latency or success-rate measurements were produced.** No API test collection, running-service evidence, or controlled live environment was available in the repository. Provider-backed endpoints depend on MongoDB, Redis, Firebase, and/or Groq, so local mocked/simulated timings would not be production measurements. Average, median, P95, min, max, and successful request percentage: **N/A—not measured**. API paths are present, including `/api/auth/login`, `/api/interview/start`, `/api/interview/answer`, `/api/resume/upload`, `/api/roadmap/generate`, and report retrieval, but source inspection is not a benchmark.

## F. AI Evaluation Results

No evaluation dataset, human annotations, ground-truth resume labels, recommendation ratings, or monitoring labels were found. Therefore MAE/RMSE, precision/recall/F1, agreement, relevance, and other model-quality metrics **cannot be calculated**. The prompts and score fields show intended output shape only; they do not establish validity, fairness, repeatability, or accuracy.

## G. Monitoring Validation Results

Source verifies event generation logic and a backend sanitizer test only. The client attempts face-present/absent, coarse head direction, tab visibility change, window blur, and answer-field paste events; camera permission/errors are also represented. Durations are thresholds in client code, and events are stored per interview with filtered metadata. No browser/device validation, labeled video set, false-positive/false-negative analysis, or integration test was found. This is **browser-based session monitoring**, not cheating, deception, gaze intent, or emotion detection.

## H. Deployment and Reliability Results

- Dockerfiles exist for gateway and services; `backend/docker-compose.yml` starts only Redis. No frontend deployment manifest, cloud-provider config, API Gateway config, CI workflow, health/readiness endpoint, uptime report, or deployment log was found.
- Service code connects to MongoDB via `MONGODB_URL`; Atlas provider and connectivity are not confirmed. Redis client uses `REDIS_URL`; a local Redis container is declared but no successful connection evidence exists.
- Root `/` routes on gateway and several services are greetings, not health checks. Interview service connects to DB before listening; several other services listen and call DB connection without awaiting it.
- Default ports and Docker `EXPOSE` values differ (for example gateway defaults to 6000 while its Dockerfile exposes 8000; the roadmap and billing Dockerfiles both expose 8004 while service defaults are 6004 and 6005). Host environment overrides may be intended but were not evidenced.
- No uptime, stability, production throughput, or deployment status can be claimed from source/configuration alone.

## I. Limitations and Unverified Claims

1. Production or historical database and API data could not be inspected; no session totals or observed response samples are available.
2. No evidence verifies MongoDB Atlas, Redis, Firebase, Groq, or Razorpay connectivity or account configuration.
3. LLM outputs are parsed as JSON but mostly lack schema/range checks and have no human-grounded evaluation.
4. Resume upload accepts PDF MIME type, not verified file content; only text extraction is present, and scan OCR was not found.
5. Browser monitoring depends on permission, model/CDN loading, and client event reporting; it is not tamper-proof and cannot establish misconduct.
6. One narrow unit test file is the only discovered test suite. Frontend lint fails; a successful build does not validate runtime workflows.
7. No unique Career Twin feature or admin workflow was identified. JWT authentication is not implemented in the inspected application flow.
8. Report PDF export uses browser print. No server-side PDF generation was identified.
9. Billing verification failure handler references an undefined `Payment` symbol, and successful verification code shown does not credit coins.
10. A Firebase service account JSON file is tracked in the repository and imported by the auth service. The audit does not reproduce its contents; rotate/revoke the credential if it is an active key and remove secrets from version control history before public release.

## J. IEEE Conference Paper Results Table

| Evaluation item | Evidence/status | Paper-safe result |
|---|---|---|
| Frontend production build | Newly executed; successful | Build completed with Vite 8.1.5; 1,129 modules transformed. |
| Unit tests | Newly executed; 4/4 pass in one file | Monitoring payload sanitizer unit checks: 4 passed, 0 failed, 0 skipped. Clearly scope this to that test file. |
| Static lint | Newly executed; failed | 49 errors and 3 warnings; do not present as a passing quality gate. |
| Completed interview sessions | No accessible records | Not measured / unavailable. |
| Interview score performance vs. humans | No labeled evaluation set | Not measured; no accuracy/agreement claim. |
| Resume extraction accuracy | No ground-truth labels | Not measured. |
| Recommendation relevance | No human ratings | Not measured. |
| Monitoring precision/recall | No labeled test data | Not measured. |
| API latency/success rate | No controlled live benchmark | Not measured. |
| Uptime / reliability | No production telemetry | Not measured. |

## K. Recommended Experiments Before Submission

1. **Freeze an evaluation build and environment:** commit hash, dependency lockfiles, hardware/browser, region, model/provider/version, prompt version, and configuration (redact secrets).
2. **Run service integration tests** against isolated test MongoDB/Redis and provider stubs, covering login/session, ownership, interview start/answer/report, resume upload, roadmap, monitoring, and billing failure/success paths.
3. **Collect a consented, anonymized interview corpus** with at least two independent human raters per answer and an adjudication protocol. Compare AI score to human aggregate using MAE/RMSE and weighted agreement; report confidence intervals and rater agreement. Define score scale first.
4. **Evaluate generated questions** with blind human ratings for relevance, role alignment, duplication, difficulty, and resume grounding; report rubric, sample size, inter-rater agreement, and uncertainty.
5. **Validate resume extraction** on resumes with manually labeled fields. Report per-field exact/normalized match or precision/recall/F1, missing-field handling, PDF type, and OCR exclusions.
6. **Evaluate roadmaps/recommendations** with blinded practitioner/user ratings and pre-defined relevance/actionability criteria; separate resume and non-resume conditions.
7. **Validate monitoring** on consented, labeled browser sessions and controlled camera/head/tab/paste cases. Report event-level precision/recall, false alerts, missed detections, latency, browser/device matrix, and camera/model failure rates. Do not label these results cheating detection.
8. **Benchmark APIs** only on a deployed or reproducibly configured environment. Warm-up then issue a declared number of requests at controlled concurrency; record raw timestamps, status, provider/model, payload class, and failures; report mean/median/P95/min/max and success rate. Separate cold start and LLM provider time from application overhead.
9. **Run reliability/load tests** with explicit traffic, duration, region, and monitoring; collect health checks, error rates, saturation, and uptime over a declared observation window.
10. Fix failing lint and billing error paths before claiming release readiness; retest and preserve CI logs as artifacts.

## L. Exact Claims That Can Safely Be Included in the Paper

Subject to matching the paper's description to the audited commit, these are defensible:

- “The prototype uses a React/Vite client and Node.js/Express services, with MongoDB/Mongoose data models and Redis-backed session/cache code.”
- “The interview workflow supports HR and technical question generation, answer feedback, and report generation through Groq-backed LangChain agents.” (Describe as implemented; do not imply measured quality.)
- “The resume upload path accepts PDF files up to 20 MB, extracts text, and requests structured resume analysis from an LLM.”
- “The browser client includes face-presence/head-direction heuristics and handlers for visibility changes and answer-field paste attempts; monitoring events are sent to the backend.”
- “In the audited repository, the monitoring payload sanitizer's four Node.js unit tests passed; the frontend production build succeeded; frontend lint reported 49 errors and 3 warnings.”
- “No human-labeled evaluation dataset or measured production API/session results were available in this audit; model-quality and production-performance metrics are therefore not reported.”

## M. Claims That Must NOT Be Included

Do not claim, absent new evidence, any of the following: AI scoring accuracy or human-level evaluation; resume extraction accuracy; recommendation effectiveness; measured user improvement; low latency/high throughput; a production API success rate; production deployment, Atlas/Redis connectivity, uptime, or stability; cheating/deception/emotion detection; tamper-proof proctoring; verified Career Twin functionality; admin capability beyond a stored role value; JWT authentication; successful PDF generation independent of browser print; or any interview/session totals or performance scores as empirical model results.

### Section IV summary for paper revision

The current evidence supports reporting a **prototype implementation and limited software checks**, not an empirical AI performance evaluation. The only new quantitative results are a successful frontend bundle, four passing sanitizer unit tests, and a failing lint run with 52 diagnostics. Interview outcomes, API timings, model-quality metrics, monitoring accuracy, and deployment reliability remain unmeasured. These should be presented as limitations and as planned experiments until a controlled dataset and reproducible evaluation are completed.
