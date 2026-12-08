import { describe, expect, it } from "vitest";
import { LEAD_STAGES, LeadStage, PACKAGE_NAME, RESOURCE_KINDS, ResourceKind } from "./index";

describe("@orvix-ai-crm/contracts", () => {
  it("exports its package name", () => {
    expect(PACKAGE_NAME).toBe("@orvix-ai-crm/contracts");
  });

  it("mirrors the fixed DB enums from PLAN C2.1, in pipeline order", () => {
    expect(LEAD_STAGES).toEqual(["new", "qualified", "booked", "won", "lost"]);
    expect(RESOURCE_KINDS).toEqual(["agent", "staff", "room"]);
  });

  it("rejects values outside the enums", () => {
    expect(LeadStage.safeParse("booked").success).toBe(true);
    expect(LeadStage.safeParse("viewing").success).toBe(false);
    expect(ResourceKind.safeParse("room").success).toBe(true);
    expect(ResourceKind.safeParse("desk").success).toBe(false);
  });
});
