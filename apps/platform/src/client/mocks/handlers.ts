import { ENDPOINTS, type EndpointId, type ProblemIssue } from "@orvix-ai-crm/contracts";
import { REALTIME_PING, REALTIME_PONG } from "@orvix-ai-crm/contracts/values";
import { http } from "msw/http";
import { ws } from "msw/ws";
import { problemResponse } from "./problem";
import { MOCK_ROUTES, type RouteContext } from "./routes";
import type { MockStore } from "./store";

/**
 * MSW handlers for every endpoint in the registry (ADR-0014 U1, ADR-0015), built from
 * `ENDPOINTS` itself so a method or path can never drift. Each request is checked the way the
 * Worker will check it (2.11): a forced preview scenario first, then the path, query and body
 * schemas (`VALIDATION_FAILED` with issues), then the route.
 *
 * Paths start with `*` so they match any origin, in the browser and in Node tests.
 */

type Issue = { path: PropertyKey[]; message: string };
type Parsed = { success: true; data: unknown } | { success: false; error: { issues: Issue[] } };
type Schema = { safeParse(value: unknown): Parsed } | null;

export interface HandlerOptions {
  /** Delay between streamed chat chunks, for a realistic typing effect in the browser. */
  delayMs?: number;
}

export const REALTIME_URL = "*/api/realtime";

function toIssues(where: string, issues: Issue[]): ProblemIssue[] {
  return issues.slice(0, 50).map((issue) => ({
    path: [where, ...issue.path.filter((p): p is string | number => typeof p !== "symbol")].slice(
      0,
      12,
    ),
    message: issue.message.slice(0, 300),
  }));
}

function check(schema: Schema, value: unknown, where: string, issues: ProblemIssue[]): unknown {
  if (schema === null) return undefined;
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  issues.push(...toIssues(where, result.error.issues));
  return undefined;
}

async function readBody(request: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return { ok: false };
  }
}

export function createHandlers(store: MockStore, options: HandlerOptions = {}) {
  const ids = Object.keys(ENDPOINTS) as EndpointId[];
  const httpHandlers = ids.map((id) => {
    const spec = ENDPOINTS[id];
    const method = spec.method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete";
    return http[method](`*${spec.path}`, async ({ request, params }) => {
      const forced = store.forcedError(id);
      if (forced !== undefined)
        return problemResponse(request, forced, { detail: "Forced by a mock scenario" });

      const issues: ProblemIssue[] = [];
      // The leading `*` wildcard is captured as param "0"; only named params belong to the contract.
      const named = Object.fromEntries(
        Object.entries(params).filter(([key]) => !/^\d+$/.test(key)),
      );
      const parsedParams = check(spec.params as Schema, named, "params", issues);
      const query = Object.fromEntries(new URL(request.url).searchParams);
      const parsedQuery = check(spec.query as Schema, query, "query", issues);
      let parsedBody: unknown;
      if (spec.body !== null) {
        const raw = await readBody(request);
        if (!raw.ok) issues.push({ path: ["body"], message: "must be JSON" });
        else parsedBody = check(spec.body as Schema, raw.value, "body", issues);
      }
      if (issues.length > 0) return problemResponse(request, "VALIDATION_FAILED", { issues });

      const context = {
        store,
        request,
        params: parsedParams,
        query: parsedQuery,
        body: parsedBody,
        spec,
        delayMs: options.delayMs ?? 0,
      } as RouteContext<typeof id>;
      return (MOCK_ROUTES[id] as (c: RouteContext<typeof id>) => Response | Promise<Response>)(
        context,
      );
    });
  });

  // `GET /api/realtime` with an upgrade: thin events plus the ping/pong heartbeat (ADR-0011).
  const realtime = ws.link(REALTIME_URL).addEventListener("connection", ({ client }) => {
    const unsubscribe = store.subscribe((event) => client.send(JSON.stringify(event)));
    client.addEventListener("message", (event) => {
      if (event.data === REALTIME_PING) client.send(REALTIME_PONG);
    });
    client.addEventListener("close", unsubscribe);
  });

  return [...httpHandlers, realtime];
}
