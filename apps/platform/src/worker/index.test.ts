import { HealthResponse, Problem } from "@orvix-ai-crm/contracts";
import { describe, expect, it } from "vitest";
import app from "./index";

describe("worker API", () => {
  it("GET /api/health returns { ok: true } (HealthResponse contract)", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(HealthResponse.parse(await res.json())).toEqual({ ok: true });
  });

  it("unknown /api path returns an RFC 9457 problem 404", async () => {
    const res = await app.request("https://demo.example.com/api/nope");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toMatch(/^application\/problem\+json/);
    expect(Problem.parse(await res.json())).toEqual({
      type: "https://demo.example.com/problems/not-found",
      title: "Not found",
      status: 404,
      detail: null,
      code: "NOT_FOUND",
    });
  });

  it("answers with a problem 404 for browser navigations to unknown API paths too", async () => {
    const res = await app.request("/api/nope", {
      headers: { Accept: "text/html", "Sec-Fetch-Mode": "navigate" },
    });
    expect(res.status).toBe(404);
    expect(Problem.parse(await res.json()).code).toBe("NOT_FOUND");
  });
});
