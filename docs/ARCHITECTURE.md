# ACTA System Architecture

## Layered Request Flow

```text
React + Vite Frontend (src/features/*)
   │  Typed REST Client (src/services/api.ts)
   ▼
Express App (server/src/app.ts)
   │  Security Headers · CORS · 6MB Limit · Sliding Rate Limit
   ▼
Versioned Routes (server/src/routes/v1.routes.ts)
   │  Zod Input Validation (server/src/schemas/validation.ts)
   ▼
┌──────────────────────────────────────────────────────────┐
│ Central Gemini Service (server/src/services/gemini.service.ts) │
│ @google/genai · Retry/Backoff · Structured JSON · Tools  │
└──────────────────────────────────────────────────────────┘
   │
   ├── Workspace 1: AgentOrchestrator (server/src/agent/*)
   │     ├── GoalAnalyzer -> Planner -> Decision/FunctionCall
   │     ├── ToolRegistry (allowlist + Zod + 15s timeout)
   │     └── Evaluator -> Replanner -> ReportBuilder
   ├── Workspace 2: AnalyticsService (server/src/modules/intelligence/*)
   │     └── Deterministic CSV/JSON stats, Z-score anomalies, OLS forecast
   ├── Workspace 3: InteractionService (server/src/modules/interaction/*)
   │     └── Context chat + Vision multimodal inspection
   └── Workspace 4: DeveloperService (server/src/modules/developer/*)
         └── Static review, debug, test synthesis, docs, refactor
   │
   ▼
PersistenceService (server/src/services/persistence.service.ts)
   └── .data/acta-store.json (bounded recent history)
```

## Framework Choice

ACTA uses the official `@google/genai` SDK directly with a custom bounded TypeScript orchestrator rather than wrapping additional agent frameworks (ADK or Genkit). This keeps the execution loop transparent, reduces dependency footprint, allows strict backend-enforced tool allowlisting and argument validation on every turn, and makes unit/integration testing deterministic.
