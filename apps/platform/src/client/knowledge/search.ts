/**
 * `/app/knowledge`'s search params (1.10b; ADR-0020 D11), validated by hand (no Zod). The route
 * tree keeps this parser in the first load, so it stays tiny and imports nothing:
 *
 * - `doc`: the open document editor, a UUID or `new`.
 */
export interface KnowledgeSearch {
  doc?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseKnowledgeSearch(raw: Record<string, unknown>): KnowledgeSearch {
  const doc = raw.doc;
  return typeof doc === "string" && (doc === "new" || UUID.test(doc))
    ? { doc: doc.toLowerCase() }
    : {};
}
