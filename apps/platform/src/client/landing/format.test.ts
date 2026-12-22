import { describe, expect, it } from "vitest";
import { factLabel, priceLabel, timeLabel } from "./format";

describe("landing display strings (formatted at build time)", () => {
  it("formats prices in whole units, with the rent interval", () => {
    expect(priceLabel(1_349_000, "one_time", "en-US", "USD")).toBe("$1,349,000");
    expect(priceLabel(3050, "month", "en-US", "USD")).toBe("$3,050 per month");
    expect(priceLabel(890, "one_time", "en-GB", "GBP")).toBe("£890");
  });

  it("formats facts with their unit, a count noun in the right plural form, the label first, or as text", () => {
    expect(factLabel({ label: "Living area", value: 3450, unit: "sq ft" }, "en-US")).toBe(
      "3,450 sq ft",
    );
    const bedrooms = { label: "Bedrooms", countNoun: { one: "bedroom", other: "bedrooms" } };
    const bathrooms = { label: "Bathrooms", countNoun: { one: "bathroom", other: "bathrooms" } };
    expect(factLabel({ ...bedrooms, value: 1 }, "en-US")).toBe("1 bedroom");
    expect(factLabel({ ...bedrooms, value: 0 }, "en-US")).toBe("0 bedrooms");
    expect(factLabel({ ...bedrooms, value: 3 }, "en-US")).toBe("3 bedrooms");
    expect(factLabel({ ...bathrooms, value: 1 }, "en-US")).toBe("1 bathroom");
    expect(factLabel({ ...bathrooms, value: 1.5 }, "en-US")).toBe("1.5 bathrooms");
    expect(factLabel({ ...bathrooms, value: 4.5 }, "en-US")).toBe("4.5 bathrooms");
    // Without a unit or a count noun the label comes first, right at any count.
    expect(factLabel({ label: "Year built", value: 1962 }, "en-US")).toBe("Year built 1962");
    expect(factLabel({ label: "Lot", value: 12500 }, "en-US")).toBe("Lot 12,500");
    expect(factLabel({ label: "Area", value: 1850, unit: "sq ft" }, "en-US")).toBe("1,850 sq ft");
    expect(factLabel({ label: "Neighborhood", value: "Decatur" }, "en-US")).toBe("Decatur");
  });

  it("formats a time of day without any date or zone", () => {
    expect(timeLabel("15:00", "en-US")).toMatch(/^3:00\s?PM$/u);
    expect(timeLabel("09:30", "en-GB")).toBe("9:30");
  });
});
