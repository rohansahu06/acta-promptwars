# ACTA Security Controls

1. **Server-Side Secret Isolation:** `GEMINI_API_KEY` is read exclusively from `process.env` in `server/src/config/env.ts` and never serialized in client bundles, API responses, or logs.
2. **Strict Tool Allowlist:** Only `web_research`, `calculate`, `manage_tasks`, `analyze_dataset`, and `generate_report` are executable (`server/src/tools/tool.registry.ts`). No shell execution, arbitrary code evaluation (`eval`/`Function`), or unrestricted filesystem reads/writes exist.
3. **Schema Validation:** Every HTTP body and model-proposed tool call is parsed with strict Zod schemas (`server/src/schemas/validation.ts`).
4. **Prompt Injection Defense:** User goals and interaction prompts are checked for override directives (`detectPromptInjection`), and external search results are tagged as untrusted data.
5. **Bounded Execution & Approval Gates:** Sessions enforce `maxSteps = 12`, `maxTaskRetries = 2`, `toolTimeoutMs = 15000`, duplicate tool-call deduplication, and explicit `AWAITING_APPROVAL` confirmation when consequential actions are detected.
6. **File & Payload Safety:** Dataset uploads are capped at `1.5 MB` (CSV/JSON only); Vision uploads are restricted to `image/png`, `image/jpeg`, `image/webp` (`<= 4 MB`); JSON request bodies are capped at `6 MB`.
7. **Rate Limiting & Log Redaction:** `/api/v1/*` routes enforce a 120 req/min sliding window per IP, and `logEvent` strips API keys and secret fields before printing structured JSON logs.
