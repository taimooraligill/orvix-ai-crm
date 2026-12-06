import { Hono } from "hono";

type AppEnv = { Bindings: CloudflareBindings };

// API routes live under /api (wrangler.jsonc routes /api/* to the Worker first).
// Routes are chained so `AppType` carries their types for the hono/client RPC client.
const api = new Hono<AppEnv>().get("/health", (c) => c.json({ ok: true }));

const app = new Hono<AppEnv>();
const routes = app.route("/api", api);

// Unknown API paths get a JSON 404 instead of Hono's plain-text default.
app.notFound((c) => c.json({ error: "not_found" }, 404));

export type AppType = typeof routes;
export default app;
