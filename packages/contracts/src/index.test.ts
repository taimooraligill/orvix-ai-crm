import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@orvix-ai-crm/contracts", () => {
  it("exports its package name", () => {
    expect(PACKAGE_NAME).toBe("@orvix-ai-crm/contracts");
  });
});
