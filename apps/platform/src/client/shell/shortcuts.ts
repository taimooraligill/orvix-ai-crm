/**
 * Workspace keyboard shortcuts (design-system §11, ADR-0017 D8). Modifier shortcuts only (WCAG
 * 2.1.4): ⌘K / Ctrl+K opens the command menu; ⌘J / Ctrl+J opens the assistant. Some Windows and
 * Linux browsers reserve Ctrl+J, so Alt+J works there too; not on macOS, where Option+J types a
 * character. Keys match by `key` or, for non-Latin layouts, by physical `code`.
 */

export type ShortcutPlatform = "mac" | "other";
export type ShortcutAction = "command" | "assistant";

export interface KeyLike {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
  repeat?: boolean;
}

export function shortcutPlatform(nav: {
  platform?: string;
  userAgent?: string;
  userAgentData?: { platform?: string };
}): ShortcutPlatform {
  const name = nav.userAgentData?.platform || nav.platform || nav.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(name) ? "mac" : "other";
}

const is = (e: KeyLike, letter: "k" | "j") =>
  e.key.toLowerCase() === letter || e.code === `Key${letter.toUpperCase()}`;

export function matchShortcut(e: KeyLike, platform: ShortcutPlatform): ShortcutAction | null {
  if (e.isComposing || e.repeat || e.shiftKey) return null;
  const primary = platform === "mac" ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (primary && !e.altKey) {
    if (is(e, "k")) return "command";
    if (is(e, "j")) return "assistant";
    return null;
  }
  // Alt+J (Windows and Linux): `code` only, since Alt can change `key` on some layouts.
  if (platform === "other" && e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyJ") {
    return "assistant";
  }
  return null;
}

/** Key caps for a hint, e.g. `["⌘", "K"]` or `["Ctrl", "K"]`. */
export function shortcutKeys(action: ShortcutAction, platform: ShortcutPlatform): string[] {
  const letter = action === "command" ? "K" : "J";
  return platform === "mac" ? ["⌘", letter] : ["Ctrl", letter];
}

/** The fallback hint (Windows and Linux): `["Alt", "J"]` for the assistant, else none. */
export function fallbackKeys(
  action: ShortcutAction,
  platform: ShortcutPlatform,
): string[] | undefined {
  return action === "assistant" && platform === "other" ? ["Alt", "J"] : undefined;
}
