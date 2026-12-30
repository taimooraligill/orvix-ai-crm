import type { CatalogItem, CatalogItemPatchRequest } from "@orvix-ai-crm/contracts";
import { minorPerUnit } from "./search";
import type { CatalogFieldSpec, CatalogSpec } from "./spec";
import type { AttributeDraft, ItemDraft } from "./validate";

/**
 * The listing editor's drafts (ADR-0020 D5), pure so node tests pin them: a listing as the form
 * holds it, an empty form, the changed fields of a save (a patch of those only), and a server
 * issue's path mapped back to its form field.
 */

function attributeDraftOf(field: CatalogFieldSpec, value: unknown): AttributeDraft | undefined {
  if (value === undefined || value === null) {
    return field.type === "multiEnum" ? [] : field.type === "boolean" ? undefined : "";
  }
  if (field.type === "multiEnum") return Array.isArray(value) ? value.map(String) : [];
  if (field.type === "boolean") return value === true;
  return String(value);
}

export function draftOf(item: CatalogItem, spec: CatalogSpec): ItemDraft {
  const factor = minorPerUnit(item.currency, spec.locale);
  const attributes: Record<string, AttributeDraft> = {};
  for (const field of spec.attributes) {
    const draft = attributeDraftOf(field, item.attributes[field.key]);
    if (draft !== undefined) attributes[field.key] = draft;
  }
  return {
    title: item.title,
    subtitle: item.subtitle ?? "",
    category: item.category,
    price: String(Math.round(item.priceCents / factor)),
    priceInterval: item.priceInterval,
    summary: item.summary,
    description: item.description,
    highlights: [...item.highlights],
    attributes,
    active: item.active,
  };
}

export function blankDraft(spec: CatalogSpec): ItemDraft {
  const attributes: Record<string, AttributeDraft> = {};
  for (const field of spec.attributes) {
    const draft = attributeDraftOf(field, undefined);
    if (draft !== undefined) attributes[field.key] = draft;
  }
  return {
    title: "",
    subtitle: "",
    category: spec.categories[0]?.key ?? "",
    price: "",
    priceInterval: "one_time",
    summary: "",
    description: "",
    highlights: [],
    attributes,
    active: true,
  };
}

export const sameDraft = (a: ItemDraft, b: ItemDraft) => JSON.stringify(a) === JSON.stringify(b);

/**
 * "Changed since you opened it" (D9): a newer version than the one the form holds. An older one is
 * never a change: writes don't clear the database's read cache (ADR-0002), so a refetch after a save
 * can bring back the one before it. `Instant` has one format, so text compares.
 */
export const changedSince = (
  opened: { updatedAt: string | null },
  latest: Pick<CatalogItem, "updatedAt">,
): boolean => opened.updatedAt !== null && latest.updatedAt > opened.updatedAt;

/** The fields that differ between two valid bodies (a patch of the changed ones only). */
export function changedFields(
  base: Record<string, unknown>,
  next: Record<string, unknown>,
): CatalogItemPatchRequest {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    if (JSON.stringify(value) !== JSON.stringify(base[key])) patch[key] = value;
  }
  return patch as CatalogItemPatchRequest;
}

/** A server `VALIDATION_FAILED` issue's path → the form field it belongs to. */
export function fieldOfPath(path: readonly (string | number)[]): string | undefined {
  const [where, key, sub] = path;
  if (where !== "body" || typeof key !== "string") return undefined;
  if (key === "attributes" && typeof sub === "string") return `attr.${sub}`;
  if (key === "highlights" && typeof sub === "number") return `highlights.${sub}`;
  if (key === "priceCents") return "price";
  return key;
}
