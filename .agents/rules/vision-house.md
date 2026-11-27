---
trigger: always_on
description: "Core stack, security, testing, UI event sourcing, and workflow rules for vision-house."
---

# Vision House Workspace Rules

1. Stack: pnpm monorepo, TypeScript strict, Fastify + Socket.io backend, Next.js + React Three Fiber frontend.
2. Never hardcode secrets or model IDs. Read them from env. Never commit .env.
3. Tests must never call real provider APIs. Use the mock adapter.
4. Avatar and UI state must come only from real backend events, never from decorative timers.
5. Every task ends with a runnable verification step I can execute myself.
6. Ask before adding any dependency not already named in the plan.
7. Keep modules small, with one responsibility per file.
