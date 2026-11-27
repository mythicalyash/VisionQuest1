# Vision House

A `pnpm` TypeScript monorepo using strict TypeScript across all packages, a Fastify + Socket.io backend (`apps/server`), a placeholder frontend (`apps/web`), and shared domain types (`packages/shared`).

## Workspace Structure

- `apps/server`: Node + TypeScript backend (Fastify, Socket.io, Zod, Vitest)
- `apps/web`: Next.js + React Three Fiber 3D house and live avatar UI
- `packages/shared`: Shared TypeScript types (`AgentId`, `TaskStatus`, `AgentStatus`, `AgentCard`, `TaskEvent`, `AgentStatusEvent`, `HandoffEvent`)

## Prerequisites

- Node.js `>=20.0.0`
- `pnpm` (`corepack enable pnpm`)

## Setup

1. Copy the environment template and fill in your local values (never commit `.env`):

   ```sh
   cp .env.example .env
   ```

2. Install workspace dependencies:

   ```sh
   pnpm install
   ```

## Scripts

Run all commands from the repository root:

- **Build all packages (TypeScript strict mode):**

  ```sh
  pnpm build
  ```

- **Run all tests (mocked / local unit tests only; no real provider API calls):**

  ```sh
  pnpm test
  ```

- **Start the backend development server:**

  ```sh
  pnpm dev
  ```

- **Query an agent adapter via the server CLI:**

  ```sh
  # Mock adapter (works with zero API keys)
  pnpm --filter server cli ask --agent mock "Hello Vision House"

  # Real provider (requires matching *_API_KEY and *_MODEL in .env)
  pnpm --filter server cli ask --agent gemini "Reply with one word: ready"
  ```

- **Print the 20-prompt task router decision table:**

  ```sh
  pnpm --filter server router:table
  ```

- **Watch live `task:event` broadcasts over Socket.io:**

  ```sh
  pnpm --filter server watch
  ```

- **Start the 3D frontend (`apps/web`):**

  ```sh
  pnpm --filter web dev
  ```

## Custom 3D Avatars (Ready Player Me)

The 3D house works immediately with colored capsule placeholders when no avatar models are present. To use custom Ready Player Me `.glb` avatars:

1. Create or download `.glb` avatar files from Ready Player Me.
2. Drop them into `apps/web/public/avatars/` named by agent ID:
   - `apps/web/public/avatars/claude.glb`
   - `apps/web/public/avatars/gpt.glb`
   - `apps/web/public/avatars/gemini.glb`
   - `apps/web/public/avatars/grok.glb`
   - `apps/web/public/avatars/deepseek.glb`
3. Reload `http://localhost:3000` — any missing `.glb` automatically falls back to its colored capsule placeholder and floating name label.

## Verification

1. Start the server (`pnpm dev`) and verify `/health`:

   ```sh
   curl -s http://127.0.0.1:4000/health
   ```

   Expected response: `{"ok":true,"service":"vision-house-server"}`.

2. In a second terminal, start the Socket.io event watcher (`pnpm --filter server watch`), then submit a task in a third terminal:

   ```sh
   curl -s -X POST http://127.0.0.1:4000/tasks \
     -H 'content-type: application/json' \
     -d '{"prompt":"Refactor this TypeScript function and add unit tests"}'
   ```

   Inspect the task status and event history via `GET /tasks/<taskId>`:

   ```sh
   curl -s http://127.0.0.1:4000/tasks/<taskId>
   ```

3. Inspect derived agent cards and running token totals via `GET /agents` and `GET /agents/<id>`:

   ```sh
   curl -s http://127.0.0.1:4000/agents
   curl -s http://127.0.0.1:4000/agents/claude
   ```

4. Trigger a dev-only station-to-station handoff walk (when `NODE_ENV !== 'production'`):

   ```sh
   curl -s -X POST http://127.0.0.1:4000/debug/handoff \
     -H 'content-type: application/json' \
     -d '{"from":"claude","to":"gemini","reason":"Check long-context spec"}'
   ```

5. Trigger a real 2-step `TaskPlan` with a `<= 280`-character handoff summary and speech bubble directly via `curl` or using the bottom prompt input at `http://localhost:3000`:

   ```sh
   curl -s -X POST http://127.0.0.1:4000/tasks \
     -H 'content-type: application/json' \
     -d '{"prompt":"Analyze this PDF vendor contract, then write a concise blog post explaining key risks"}'
   ```

   Watch the `pnpm dev` server terminal for `[agent:message]`, and at `http://localhost:3000` inspect the routing decision pill, Gemini's doorway walk + speech bubble, the bottom-left **Agent Messages** panel, the delivering avatar's walk up to **Vision's Lookout**, and the bottom-right **Final Answer** panel.

6. Deposit and read a Shared Library note (`<= 500` characters):

   ```sh
   curl -s -X POST http://127.0.0.1:4000/library/notes \
     -H 'content-type: application/json' \
     -d '{"authorAgentId":"gemini","title":"Vendor SLA","content":"Renewal window closes Nov 15."}'
   ```

   Inspect the glowing 3D book on the Shared Library desk at `http://localhost:3000` (or click **Shared Library · 1 book**), and read it as another agent:

   ```sh
   curl -s "http://127.0.0.1:4000/library/notes/<noteId>?reader=claude"
   ```
