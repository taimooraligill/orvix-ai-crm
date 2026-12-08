import type { HealthResponse, Problem } from "@orvix-ai-crm/contracts";
import { ERROR_STATUS, ERROR_TITLE, problemTypePath } from "@orvix-ai-crm/contracts/values";
import { Hono } from "hono";

type AppEnv = { Bindings: CloudflareBindings };

// API routes live under /api (wrangler.jsonc routes /api/* to the Worker first).
// Routes are chained so `AppType` carries their types for the hono/client RPC client.
// Bodies are checked against the contracts at compile time (`satisfies`); responses are never
// re-validated at runtime (ADR-0014).
const api = new Hono<AppEnv>().get("/health", (c) => c.json({ ok: true } satisfies HealthResponse));

const app = new Hono<AppEnv>();
const routes = app.route("/api", api);

// Unknown API paths get an RFC 9457 problem (ADR-0014, U3) instead of Hono's plain-text default.
// `type` is resolved against the request origin, so it's absolute on every deploy.
app.notFound((c) => {
  const code = "NOT_FOUND";
  const problem = {
    type: new URL(problemTypePath(code), c.req.url).href,
    title: ERROR_TITLE[code],
    status: ERROR_STATUS[code],
    detail: null,
    code,
  } satisfies Problem;
  return c.json(problem, problem.status, { "Content-Type": "application/problem+json" });
});

export type AppType = typeof routes;
export default app;
