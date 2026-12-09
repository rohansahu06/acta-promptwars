# ACTA — Autonomous Intelligence & Execution Platform

**Think. Decide. Execute.**

ACTA is a Google-powered multi-mode AI execution workbench built for **PromptWars × Rungta University (Challenge 1 — Autonomous Systems)**, with integrated capabilities across Intelligence & Prediction, Human-AI Interaction, and Developer Tools.

---

## Problem Statement

Most AI interfaces act as passive single-turn chatbots that return unverified text checklists. Complex tasks require structured planning, dependency tracking, validated tool execution, failure observation, adaptive replanning, and verifiable outcome reporting.

## Solution Overview

ACTA provides four connected workspaces backed by a shared Express + TypeScript + `@google/genai` backend:

1. **Autonomous Execution (Primary Workspace):** Decomposes natural-language goals into dependency-aware tasks, selects allowlisted backend tools via Gemini Function Calling, executes real operations, evaluates actual outputs, adapts when tasks fail within bounded retries, and produces a structured Final Execution Report.
2. **Intelligence & Prediction:** Parses uploaded CSV/JSON datasets, computes deterministic descriptive statistics (count, sum, mean, median, min, max, standard deviation), missing/duplicate audits, z-score anomalies, and OLS linear trend forecasts (with explicit limitations and 95% bounds), then uses Gemini to interpret the computed metrics.
3. **Human-AI Interaction:** Provides context-aware Gemini conversation, grounded multimodal image inspection (`image/png`, `image/jpeg`, `image/webp`), browser Web Speech API voice input/output with unsupported-browser fallbacks, and one-click delegation to Autonomous Execution.
4. **Developer Tools & AI Engineering:** Performs static code review, root-cause debugging, unit test synthesis, documentation generation, and refactoring using structured Gemini schemas without ever executing untrusted user code.

---

## Agent Execution Lifecycle

`Goal Input` → `Prompt-Injection & Schema Validation` → `Stage 1: Goal Understanding` → `Stage 2: Dependency Task Planning` → `Optional Approval Gate` → `Stage 3–4: Gemini Function Calling & Backend Validation` → `Stage 5: Bounded Tool Execution` → `Stage 6: Result Evaluation` → `Stage 7: Adaptive Replanning` → `Stage 8: Final Execution Report`

### Implemented Backend Tools (`server/src/tools/tool.registry.ts`)
- `web_research`: Retrieves public web findings and grounded source URLs via Gemini Google Search grounding (`googleSearch: {}`).
- `calculate`: Safe recursive-descent mathematical expression evaluator (`+`, `-`, `*`, `/`, `^`, `%`, `sqrt`, `abs`, `round`, `floor`, `ceil`, `log`, `log10`, `pow`, `min`, `max`) with zero `eval()` or `Function()` usage.
- `manage_tasks`: Mutates internal session tasks (`add_task`, `skip_task`, `update_note`).
- `analyze_dataset`: Invokes the Intelligence workspace analytics engine on an uploaded dataset ID.
- `generate_report`: Compiles the Final Execution Report (`SUCCESS`, `PARTIAL`, or `FAILED`) strictly from recorded task outcomes and tool logs.

---

## Technology Stack & Google Integrations

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide Icons
- **Backend:** Node.js, TypeScript (`tsx`), Express 4, Zod
- **AI Engine:** Official `@google/genai` SDK (`gemini-4-hydrogen` default, configurable via `GEMINI_MODEL`)
- **Testing:** Vitest (`tests/*.test.ts`)
- **Deployment Target:** Google Cloud Run / AI Studio server-side runtime on port `3000`

See `GOOGLE_INTEGRATIONS.md` for exact implementation status and limitations of each Google service.

---

## Security & Safety Controls

- `GEMINI_API_KEY` is read strictly on the server (`process.env.GEMINI_API_KEY`) and never sent to browser code.
- Strict tool allowlist (`ALLOWED_TOOLS`) and Zod argument validation on every API route and model-proposed function call.
- Prompt-injection heuristic checks and untrusted-content framing on external research results.
- Bounded execution (`maxSteps = 12`, `maxTaskRetries = 2`, `toolTimeoutMs = 15000`) and duplicate tool-call prevention.
- Explicit user confirmation gate (`AWAITING_APPROVAL`) before consequential actions when enabled.
- Sliding-window rate limiting (`120 req/min` on `/api/v1`) and 6 MB request body limits.

---

## Project Folder Structure

```text
├── server.ts                          # Express + Vite dev/prod entrypoint (port 3000)
├── server/src/
│   ├── app.ts                         # Express app factory, CORS, rate limit, error handler
│   ├── config/env.ts                  # Typed environment config & safety bounds
│   ├── agent/                         # Goal analyzer, planner, orchestrator, evaluator, replanner
│   ├── tools/                         # Strict tool registry & 5 real backend tools
│   ├── modules/
│   │   ├── intelligence/              # Deterministic CSV/JSON stats, anomalies, OLS forecast
│   │   ├── interaction/               # Multimodal chat & vision handlers
│   │   └── developer/                 # Static code review, debug, test/doc/refactor service
│   ├── routes/v1.routes.ts            # Versioned /api/v1 endpoints
│   ├── schemas/validation.ts          # Zod schemas & prompt-injection guards
│   ├── services/                      # Gemini client, intent router, JSON persistence
│   └── utils/logger.ts                # Structured JSON logger with secret redaction
├── src/
│   ├── shared/types.ts                # Shared TypeScript contracts
│   ├── services/api.ts                # Centralized frontend API client
│   ├── components/                    # AppShell, StatusText, ErrorBanner
│   └── features/                      # Overview, Autonomous, Intelligence, Interaction, Developer, History
├── tests/                             # Vitest unit & integration suites
└── docs/                              # Architecture, API, Security, and Demo guides
```

---

## Setup & Running Locally

### Environment Variables
Copy `.env.example` or configure server secrets in AI Studio:

- `GEMINI_API_KEY` (required for AI endpoints)
- `GEMINI_MODEL` (optional, defaults to `gemini-4-hydrogen`)
- `PORT` (defaults to `3000`)
- `ALLOWED_ORIGIN` (optional comma-separated CORS allowlist)

### Commands
```bash
npm install
npm run dev        # Starts Express + Vite middleware on http://localhost:3000
npm run lint       # Runs tsc --noEmit
npm test           # Runs Vitest suite (21 tests across 5 files)
npm run build      # Builds production frontend bundle into dist/
npm start          # Runs production server serving dist/ and /api/v1
```

---

## Known Limitations

- Session history uses a lightweight local JSON store (`.data/acta-store.json`) rather than Cloud Firestore; ephemeral container restarts without persistent volumes will reset stored sessions.
- Web voice input/output relies on browser Web Speech APIs (`SpeechRecognition` / `speechSynthesis`), which vary across browsers and fall back cleanly to text input when unavailable.
- Linear trend forecasting uses Ordinary Least Squares (OLS) and intentionally refuses datasets with fewer than 5 numeric points.
- Live Gemini API execution requires `GEMINI_API_KEY` to be configured at runtime.
