import { resolveAddress } from "./gallery";
import { watchReady } from "./ready";

/**
 * Starts the ready mark (ADR-0023) for an address the gallery lists. Before anything renders, so it
 * counts the first requests; on live pages too, and without the preview pages' own code.
 */
export function watchPage(): void {
  const at = resolveAddress(location.href);
  if (at.kind === "entry") watchReady(at.entry);
}
