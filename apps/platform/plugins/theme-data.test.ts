import { PRESETS } from "@orvix-ai-crm/core";
import { APPEARANCE_SCRIPT } from "@orvix-ai-crm/ui/build";
import { describe, expect, it } from "vitest";
import { THEMED_BRANDS, themeData } from "./theme-data.ts";

describe("theme data (build time)", () => {
  const production = themeData({ preview: false });
  const preview = themeData({ preview: true });

  it("themes the agency and every configured vertical, and only those in production", () => {
    expect(THEMED_BRANDS.map((b) => b.key)).toEqual(["agency", "real-estate"]);
    for (const key of ["agency", "real-estate"]) {
      expect(production.css).toContain(`[data-preset="${key}"] {`);
      expect(production.css).toContain(`[data-mode="dark"] [data-preset="${key}"] {`);
    }
    for (const preset of PRESETS)
      expect(production.css).not.toContain(`[data-preset="${preset.key}"]`);
    expect(production.fontReport).toEqual({});
  });

  it("adds the six preset scopes and the font report in preview builds", () => {
    for (const preset of PRESETS) expect(preview.css).toContain(`[data-preset="${preset.key}"] {`);
    expect(preview.fontReport["source-serif-4-latin-opsz-normal"]).toBeGreaterThan(100_000);
    expect(preview.fontReport["source-serif-4-latin-wght-normal"]).toBeLessThan(60_000);
  });

  it("gives <html> the agency scope and the design-system §13 defaults (Dark)", () => {
    expect(production.htmlAttributes).toEqual({
      "data-preset": "agency",
      "data-mode": "dark",
      "data-surfaces": "glass",
      "data-motion": "full",
      "data-density": "comfortable",
      "data-text": "m",
    });
    expect(production.themeColor).toBe("#0b0e14");
    expect(production.headScript).toBe(APPEARANCE_SCRIPT);
  });

  it("ships the OFL licence of both fonts", () => {
    expect(production.licences.map((l) => l.fileName)).toEqual([
      "fonts/OFL-Inter.txt",
      "fonts/OFL-SourceSerif4.txt",
    ]);
    for (const l of production.licences)
      expect(l.source).toContain("SIL Open Font License, Version 1.1");
  });
});

describe("brand registry, virtual:orvix-brands (ADR-0017 U5)", () => {
  const { brands } = themeData({ preview: false });

  it("lists the agency first, then each vertical, with only what the shell shows", () => {
    expect(brands.map((b) => b.key)).toEqual(THEMED_BRANDS.map((b) => b.key));
    for (const b of brands)
      expect(Object.keys(b).sort()).toEqual(
        [
          "chat",
          "dir",
          "key",
          "locale",
          "logo",
          "name",
          "qualification",
          "sampleContact",
          "site",
          "stages",
          "terminology",
        ].sort(),
      );
    const [agency, realEstate] = brands;
    expect(agency?.terminology).toBeNull();
    expect(agency?.stages).toBeNull();
    expect(agency?.site).toBeNull();
    expect(agency?.sampleContact).toBeNull();
    expect(realEstate?.site).toBe("demo");
    expect(realEstate?.sampleContact?.email).toMatch(/@example\.com$/);
    expect(agency?.logo.tile).toMatch(/^<svg[\s>]/);
    expect(realEstate?.dir).toBe("ltr");
    expect(realEstate?.terminology?.catalogItem.other).toBe("Properties");
    expect(Object.keys(realEstate?.stages ?? {})).toEqual([
      "new",
      "qualified",
      "booked",
      "won",
      "lost",
    ]);
  });

  it("inlines each brand's own SVG files, and the logo name matches the brand", () => {
    for (const b of brands) {
      expect(b.logo.mark).toMatch(/^<svg[\s>][\s\S]*<\/svg>$/);
      expect(b.logo.name).toBe(b.name);
      expect(
        `${b.logo.wordmark.lead}${b.logo.wordmark.trail ? ` ${b.logo.wordmark.trail}` : ""}`,
      ).toBe(b.name);
    }
  });

  it("carries no landing copy, prompts, seed paths or contact data but the demo's sample details", () => {
    // The one address the browser may hold: what a demo's booking form opens with (1.13, ADR-0023).
    const json = JSON.stringify(brands.map(({ sampleContact: _sample, ...rest }) => rest));
    for (const leak of ["seed/", "system.md", "headline", "faq", "persona", "escalation", "@"])
      expect(json.includes(leak), leak).toBe(false);
    expect(brands.map((brand) => brand.sampleContact)).toEqual(
      THEMED_BRANDS.map(({ vertical }) => vertical?.sampleContact ?? null),
    );
  });

  it("carries each vertical's chat copy from its config (1.8b), none for the agency", () => {
    const [agency, realEstate] = brands;
    expect(agency?.chat).toBeNull();
    const vertical = THEMED_BRANDS[1]?.vertical;
    expect(realEstate?.chat?.disclosure).toBe(vertical?.agent.disclosure);
    expect(realEstate?.chat?.suggestions).toEqual(vertical?.showcase.scenarios.map((s) => s.label));
    expect(realEstate?.chat?.cardSpec.fields.map((f) => f.key)).toEqual(
      vertical?.catalog.cardFields,
    );
  });

  it("carries each vertical's qualification labels for the client drawer (1.9a, U3), not its LLM descriptions", () => {
    const [agency, realEstate] = brands;
    expect(agency?.qualification).toBeNull();
    const fields = THEMED_BRANDS[1]?.vertical?.qualification.fields ?? [];
    expect(realEstate?.qualification?.map((f) => [f.key, f.type, f.label])).toEqual(
      fields.map((f) => [f.key, f.type, f.label]),
    );
    for (const spec of realEstate?.qualification ?? []) {
      expect(Object.keys(spec)).not.toContain("description");
      const source = fields.find((f) => f.key === spec.key);
      if (spec.type === "enum" || spec.type === "multiEnum")
        expect(spec.options).toEqual(
          source && "options" in source
            ? source.options.map(({ value, label }) => ({ value, label }))
            : [],
        );
    }
  });
});

describe("landing data, virtual:orvix-landing (ADR-0017 'Revision 1.7')", () => {
  const { landing, favicon } = themeData({ preview: false });

  it("carries the agency copy and each featured vertical's showcase", () => {
    expect(landing.copy.hero.headline.length).toBeGreaterThan(0);
    expect(landing.showcase.map((s) => s.key)).toEqual(landing.landing.verticals);
    expect(landing.metrics).toEqual([]);
    const [featured] = landing.showcase;
    expect(featured?.scenarios).toHaveLength(3);
    expect(
      featured?.listings.every((l) => l.still.webp.startsWith(`/media/${featured.key}/`)),
    ).toBe(true);
  });

  it("ships no lead names, emails or phone numbers, and no hotlinked photo", () => {
    const json = JSON.stringify(landing);
    expect(json).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i);
    expect(json).not.toMatch(/\(\d{3}\) \d{3}-\d{4}/);
    expect(json).not.toContain("images.unsplash.com");
    for (const name of ["Elena Vasquez", "Nadia Brooks", "Tyler Nguyen"])
      expect(json).not.toContain(name);
  });

  it("formats display strings at build time", () => {
    const listing = landing.showcase[0]?.listings[0];
    expect(listing?.priceLabel).toMatch(/^\$[\d,]+/);
    expect(listing?.factLabels.length).toBeGreaterThan(0);
    const booked = landing.showcase[0]?.scenarios.flatMap((s) => s.messages).find((m) => m.booking);
    expect(booked?.booking?.timeLabel).toMatch(/\d:\d{2}/);
  });

  it("builds the favicon from the agency tile with no CSS variables", () => {
    expect(favicon).toMatch(/^<svg /);
    expect(favicon).not.toContain("var(");
    expect(favicon).not.toContain("aria-hidden");
  });
});
