/**
 * Appearance preferences (design-system §13, ADR-0012 revision 1.5). Each maps to one attribute on
 * `<html>` (`data-<name>`). Stored as JSON under one `localStorage` key; anything not in these
 * lists is ignored, so a tampered value can never reach the DOM.
 */

export const APPEARANCE_STORAGE_KEY = "orvix:appearance";

export const APPEARANCE_OPTIONS = {
  mode: ["light", "dark", "system"],
  surfaces: ["glass", "solid"],
  motion: ["full", "reduced"],
  density: ["comfortable", "compact"],
  text: ["s", "m", "l"],
} as const;

export type AppearanceName = keyof typeof APPEARANCE_OPTIONS;
export type Appearance = {
  -readonly [K in AppearanceName]: (typeof APPEARANCE_OPTIONS)[K][number];
};
export type ResolvedMode = "light" | "dark";

/** Design-system §13 defaults; also written into the HTML, so no-JS visitors get them. */
export const APPEARANCE_DEFAULTS: Readonly<Appearance> = {
  mode: "dark",
  surfaces: "glass",
  motion: "full",
  density: "comfortable",
  text: "m",
};

export const APPEARANCE_NAMES = Object.keys(APPEARANCE_OPTIONS) as AppearanceName[];

function allowed<K extends AppearanceName>(name: K, value: unknown): value is Appearance[K] {
  return (APPEARANCE_OPTIONS[name] as readonly unknown[]).includes(value);
}

/** Parses a stored JSON string into a full preference set; invalid parts fall back to defaults. */
export function parseAppearance(stored: string | null): Appearance {
  const result: Appearance = { ...APPEARANCE_DEFAULTS };
  let raw: unknown;
  try {
    raw = stored === null ? {} : JSON.parse(stored);
  } catch {
    return result;
  }
  if (typeof raw !== "object" || raw === null) return result;
  const record = raw as Record<string, unknown>;
  for (const name of APPEARANCE_NAMES) {
    const value = record[name];
    if (allowed(name, value)) (result as Record<AppearanceName, string>)[name] = value;
  }
  return result;
}

export function resolveMode(mode: Appearance["mode"], prefersDark: boolean): ResolvedMode {
  if (mode === "system") return prefersDark ? "dark" : "light";
  return mode;
}

/** The attributes `<html>` should carry for a preference set. */
export function appearanceAttributes(
  appearance: Appearance,
  prefersDark: boolean,
): Record<`data-${AppearanceName}`, string> {
  return {
    "data-mode": resolveMode(appearance.mode, prefersDark),
    "data-surfaces": appearance.surfaces,
    "data-motion": appearance.motion,
    "data-density": appearance.density,
    "data-text": appearance.text,
  };
}
