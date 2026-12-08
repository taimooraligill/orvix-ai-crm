import agency from "@orvix-ai-crm/agency";
import agencyMark from "@orvix-ai-crm/agency/assets/mark.svg?raw";
import agencyTile from "@orvix-ai-crm/agency/assets/tile.svg?raw";
import { type BrandSeeds, PRESETS } from "@orvix-ai-crm/core";
import type { LogoBrand } from "@orvix-ai-crm/ui";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import realEstateMark from "@orvix-ai-crm/vertical-real-estate/assets/mark.svg?raw";

/** Scopes the preview can show: the configured brands, then the six presets (preview builds only). */
export interface PreviewScope {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly seeds: BrandSeeds;
  readonly heading: "sans" | "serif";
  readonly brand?: {
    readonly name: string;
    readonly lead: string;
    readonly trail?: string;
    readonly mark: string;
  };
}

const presetNameOf = (seeds: BrandSeeds) =>
  PRESETS.find(
    (p) =>
      p.seeds.primary.toLowerCase() === seeds.primary.toLowerCase() &&
      p.seeds.secondary.toLowerCase() === seeds.secondary.toLowerCase(),
  )?.name ?? "custom seeds";

export const SCOPES: readonly PreviewScope[] = [
  {
    key: "agency",
    label: agency.brand.name,
    detail: `Agency brand · ${presetNameOf(agency.brand.tokens)}`,
    seeds: agency.brand.tokens,
    heading: agency.brand.tokens.heading,
    brand: {
      name: agency.brand.name,
      lead: agency.brand.logo.wordmark.lead,
      trail: agency.brand.logo.wordmark.trail,
      mark: agencyMark,
    },
  },
  {
    key: realEstate.key,
    label: realEstate.brand.name,
    detail: `Demo vertical · ${presetNameOf(realEstate.brand.tokens)}`,
    seeds: realEstate.brand.tokens,
    heading: realEstate.brand.tokens.heading,
    brand: {
      name: realEstate.brand.name,
      lead: realEstate.brand.logo.wordmark.lead,
      trail: realEstate.brand.logo.wordmark.trail,
      mark: realEstateMark,
    },
  },
  ...PRESETS.map((p) => ({
    key: p.key,
    label: p.name,
    detail: "Palette preset",
    seeds: p.seeds,
    heading: "serif" as const,
  })),
];

export const AGENCY_SCOPE = SCOPES[0] as PreviewScope;
export const AGENCY_TILE = agencyTile;
export const scopeByKey = (key: string): PreviewScope =>
  SCOPES.find((s) => s.key === key) ?? AGENCY_SCOPE;

/** The agency brand for `<Logo>` (mark, tile and text wordmark from config). */
export const AGENCY_LOGO: LogoBrand = {
  name: agency.brand.name,
  mark: agencyMark,
  tile: agencyTile,
  wordmark: { lead: agency.brand.logo.wordmark.lead, trail: agency.brand.logo.wordmark.trail },
};
