import { describe, expect, it } from "vitest";
import { factLabel, priceLabel, timeLabel } from "./format";

describe("landing display strings (formatted at build time)", () => {
  it("formats prices in whole units, with the rent interval", () => {
    expect(priceLabel(1_349_000, "one_time", "en-US", "USD")).toBe("$1,349,000");
    expect(priceLabel(3050, "month", "en-US", "USD")).toBe("$3,050 per month");
    expect(priceLabel(890, "one_time", "en-GB", "GBP")).toBe("£890");
  });

  it("formats facts with their unit, or the lower-cased label, or as text", () => {
    expect(factLabel({ label: "Living area", value: 3450, unit: "sq ft" }, "en-US")).toBe(
      "3,450 sq ft",
    );
    expect(factLabel({ label: "Bathrooms", value: 4.5 }, "en-US")).toBe("4.5 bathrooms");
    expect(factLabel({ label: "Neighborhood", value: "Decatur" }, "en-US")).toBe("Decatur");
  });

  it("formats a time of day without any date or zone", () => {
    expect(timeLabel("15:00", "en-US")).toMatch(/^3:00\s?PM$/u);
    expect(timeLabel("09:30", "en-GB")).toBe("9:30");
  });
});
