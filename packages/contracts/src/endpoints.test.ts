import { describe, expect, it } from "vitest";
import * as z from "zod";
import { ENDPOINTS, type Endpoint, implicitErrors } from "./endpoints";
import { ERROR_CODES } from "./values";

const entries = Object.entries(ENDPOINTS) as [string, Endpoint][];

describe("endpoint registry (U1)", () => {
  it("has one entry per method and path", () => {
    const routes = entries.map(([, e]) => `${e.method} ${e.path}`);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it.each(entries)("%s: path params match its params schema", (_id, e) => {
    const placeholders = [...e.path.matchAll(/:([a-zA-Z]+)/g)].map((match) => match[1]);
    expect(Object.keys(e.params?.shape ?? {})).toEqual(placeholders);
  });

  it.each(entries)("%s: GET and DELETE carry no body", (_id, e) => {
    if (e.method === "GET" || e.method === "DELETE") expect(e.body).toBeNull();
  });

  it.each(entries)("%s: query strings carry only strings", (_id, e) => {
    if (e.query === null) return;
    const json = z.toJSONSchema(e.query, { io: "input" }) as {
      properties: Record<string, { type?: string }>;
    };
    for (const [key, property] of Object.entries(json.properties)) {
      expect(property.type, `${key} must be a string in a query string`).toBe("string");
    }
  });

  it.each(entries)("%s: response matches its kind and status", (_id, e) => {
    const bodiless = e.status === 204 || e.status === 101 || e.kind !== "json";
    expect(e.response === null).toBe(bodiless);
    if (e.kind === "websocket") expect([e.method, e.status]).toEqual(["GET", 101]);
    if (e.status === 201) expect(e.method).toBe("POST");
  });

  it.each(entries)("%s: lists real, non-implicit error codes once", (_id, e) => {
    const implicit = new Set(implicitErrors(e));
    for (const code of e.errors) {
      expect(ERROR_CODES).toContain(code);
      expect(implicit.has(code), `${code} is implicit`).toBe(false);
    }
    expect(new Set(e.errors).size).toBe(e.errors.length);
  });

  it("only health, warm and me are public", () => {
    const publicIds = entries.filter(([, e]) => e.access === "public").map(([id]) => id);
    expect(publicIds.sort()).toEqual(["session.me", "system.health", "system.warm"]);
  });

  it("adds implicit errors by shape", () => {
    expect(implicitErrors(ENDPOINTS["system.health"])).toEqual(["INTERNAL", "UNAVAILABLE"]);
    expect(implicitErrors(ENDPOINTS["bookings.create"])).toEqual([
      "INTERNAL",
      "UNAVAILABLE",
      "UNAUTHENTICATED",
      "VALIDATION_FAILED",
    ]);
  });
});
