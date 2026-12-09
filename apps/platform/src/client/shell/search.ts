/**
 * Search params of the workspace routes (ADR-0017 §2), checked by hand so no Zod reaches the client
 * entry (ADR-0014 U2). Unknown or malformed values are dropped, never passed on.
 *
 * - `panel`: `ai` | `appearance` (`none` or absent: no panel). Deep links open it without animation.
 * - Preview builds only: `preset` (a `data-preset` scope key) and `dir=rtl`, for the brand-switching
 *   gate. Production ignores them.
 */

export type PanelId = "ai" | "appearance";

export interface WorkspaceSearch {
  panel?: PanelId;
  preset?: string;
  dir?: "rtl";
}

const SCOPE_KEY = /^[a-z][a-z0-9-]{0,31}$/;

export function parseWorkspaceSearch(
  raw: Record<string, unknown>,
  { preview }: { preview: boolean },
): WorkspaceSearch {
  const search: WorkspaceSearch = {};
  if (raw.panel === "ai" || raw.panel === "appearance") search.panel = raw.panel;
  if (preview) {
    if (typeof raw.preset === "string" && SCOPE_KEY.test(raw.preset)) search.preset = raw.preset;
    if (raw.dir === "rtl") search.dir = "rtl";
  }
  return search;
}
