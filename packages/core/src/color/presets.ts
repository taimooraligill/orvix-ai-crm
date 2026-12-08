/**
 * The six named palette presets (design-system §5, ADR-0012). Lagoon is the Orvix Systems
 * default; the others are client and vertical presets. Data only: brands are configured in
 * `agency/` and `verticals/*` (their seeds are tested against these). Preset scopes are emitted
 * only in preview builds.
 */

/** A brand's three seeds plus the optional dark-mode primary (`#RRGGBB`, either case). */
export interface BrandSeeds {
  readonly primary: string;
  readonly primaryDark?: string;
  readonly secondary: string;
  readonly tint: string;
}

export interface PalettePreset {
  /** Scope key (`data-preset`) in preview builds. */
  readonly key: string;
  readonly name: string;
  readonly seeds: BrandSeeds;
}

export const PRESETS: readonly PalettePreset[] = [
  {
    key: "lagoon",
    name: "Lagoon",
    seeds: { primary: "#0F7F79", primaryDark: "#14A19A", secondary: "#3A2E29", tint: "#E2EBEA" },
  },
  {
    key: "navy",
    name: "Navy",
    seeds: { primary: "#1C3A66", primaryDark: "#1579E6", secondary: "#0D2140", tint: "#E8EDF4" },
  },
  {
    key: "cobalt",
    name: "Cobalt",
    seeds: { primary: "#295FD4", primaryDark: "#3577EE", secondary: "#101F45", tint: "#EAEEF8" },
  },
  {
    key: "pine",
    name: "Brass & Pine",
    seeds: { primary: "#E0A82E", primaryDark: "#E0A82E", secondary: "#2F4A3E", tint: "#E3E7E2" },
  },
  {
    key: "harbour",
    name: "Harbour",
    seeds: { primary: "#E08A3C", primaryDark: "#E08A3C", secondary: "#2F4A66", tint: "#E1E5EA" },
  },
  {
    key: "terracotta",
    name: "Terracotta",
    seeds: { primary: "#B84F2C", primaryDark: "#D4663F", secondary: "#1F4447", tint: "#EFE7E0" },
  },
];
