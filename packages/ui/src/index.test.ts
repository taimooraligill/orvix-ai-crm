import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@orvix-ai-crm/ui", () => {
  it("exports its package name", () => {
    expect(PACKAGE_NAME).toBe("@orvix-ai-crm/ui");
  });
});
