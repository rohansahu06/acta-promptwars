# ACTA API Reference (`/api/v1`)

All endpoints return JSON. Validation errors return `400`, missing resources `404`, rate limits `429`, missing server API key `503`, and upstream Gemini issues `502`.

## Health & Routing

- `GET /api/v1/health` — Returns `{ status: "ok", service, timestamp, geminiConfigured, model, persistenceMode }`.
- `POST /api/v1/route` — Body `{ input: string }`. Classifies request into `autonomous | intelligence | interaction | developer | clarify`.

## Autonomous Execution

- `POST /api/v1/agent/execute` — Body `{ goal: string, requireApprovalForExternalActions?: boolean, datasetId?: string }`. Runs Goal Analysis + Planning and starts bounded execution. Returns `201 { session }`.
- `GET /api/v1/agent/:sessionId` — Returns current `{ session }` including live tasks, tool execution records, adaptations, and final report.
- `POST /api/v1/agent/:sessionId/approve` — Body `{ approved: boolean, note?: string }`. Resumes or cancels a session in `AWAITING_APPROVAL`.
- `POST /api/v1/agent/:sessionId/cancel` — Cancels a running session and generates a partial/cancelled final report.
- `GET /api/v1/agent/:sessionId/report` — Returns `{ report }` when generated.

## Intelligence & Prediction

- `POST /api/v1/intelligence/upload` — Body `{ datasetName, format: "csv" | "json", content }`. Validates, parses, and returns `datasetId` + column profiles.
- `POST /api/v1/intelligence/analyze` — Body `{ datasetName, format, content, groupColumn?, valueColumn?, includeAiInterpretation? }`. Computes deterministic stats, anomalies, OLS forecast, and optional Gemini interpretation.
- `POST /api/v1/intelligence/forecast` — Body `{ datasetName, format, content, targetColumn, horizon? }`. Computes OLS forecast and limitations for `targetColumn`.

## Human-AI Interaction

- `GET /api/v1/interaction/history` — Returns persisted `{ messages }`.
- `DELETE /api/v1/interaction/history` — Clears persisted chat history.
- `POST /api/v1/interaction/chat` — Body `{ message, history? }`. Returns `{ userMessage, assistantMessage }`.
- `POST /api/v1/interaction/vision` — Body `{ prompt, mimeType: "image/png" | "image/jpeg" | "image/webp", imageBase64, imageName? }`.

## Developer Tools & History

- `POST /api/v1/developer/:operation` (`review | debug | tests | docs | refactor`) — Body `{ language, fileName?, code, errorMessage?, context? }`.
- `GET /api/v1/history` — Returns `{ executions, analyses, developerReviews, stats }`.
