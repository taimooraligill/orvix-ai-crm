import * as z from "zod";
import { CITATION_HANDLE_SOURCE, IMAGE_TYPES, LIMITS, utf8ByteLength } from "./values";

/**
 * Shared field types (ADR-0014). Rules for every contract:
 * - Wire shapes only: no `.default()` and no `.transform()`, so the validated type equals the
 *   input type, JSON Schema generation works, and `hono/client` types are exact. Services
 *   normalise (trim, lowercase email) after validation.
 * - Responses use `null` for an absent value (keys always present); only partial-update
 *   request bodies use optional keys.
 *
 * `Slug`, `FieldKey` and `Currency` moved here from `@orvix-ai-crm/config` in 1.3 (U7), unchanged.
 */

// ── Identifiers ───────────────────────────────────────────────────────────────────────────────

/** A database ID: an RFC 9562 UUID (v4 from `gen_random_uuid()` or v7 from PG 18 `uuidv7()`). */
export const Uuid = z.uuid();
export type Uuid = z.infer<typeof Uuid>;

/**
 * A Better Auth user ID: an opaque string (Better Auth generates its own IDs unless configured
 * otherwise; decided in 2.9), so it is not assumed to be a UUID.
 */
export const UserId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "must be an opaque user ID");

export const Slug = z
  .string()
  .max(40)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, "must be a lowercase slug such as `in-person-showing`");

export const FieldKey = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]{0,31}$/, "must be a camelCase identifier such as `bedroomsMin`");

/** A booking reference the visitor can read out or type; matched case-insensitively. */
export const RefCode = z
  .string()
  .min(6)
  .max(17)
  .regex(
    /^[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]{3,8})?$/,
    "must be a booking reference such as `CF-7K3M9Q`",
  );

/** A client-generated idempotency key (`crypto.randomUUID()`), for REST writes (D1). */
export const IdempotencyKey = Uuid;

/**
 * An opaque HMAC slot token issued by availability (PLAN C2.2). The format is fixed in 2.5; the
 * contract checks the URL-safe character set and a length cap (the model copies it verbatim).
 */
export const SlotToken = z
  .string()
  .min(16)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/, "must be an opaque slot token");

/** An opaque pagination cursor. */
export const Cursor = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/, "must be an opaque cursor");

/** A citation handle such as `c3` (U5). */
export const CitationHandle = z
  .string()
  .regex(new RegExp(`^${CITATION_HANDLE_SOURCE}$`), "must be a citation handle such as `c3`");

/** A short git SHA or a full one. */
export const GitSha = z.string().regex(/^[0-9a-f]{7,40}$/, "must be a lowercase git SHA");

// ── Text ──────────────────────────────────────────────────────────────────────────────────────

/** Control characters, except tab, line feed and carriage return in multi-line text. */
const CONTROL = /\p{Cc}/u;
const CONTROL_EXCEPT_LINE_BREAKS = /[^\P{Cc}\t\n\r]/u;
/** Bidi embeddings, overrides and isolates (Trojan-Source-style spoofing in names and notes). */
const BIDI_CONTROL = /[‪-‮⁦-⁩]/u;
const HAS_VISIBLE = /\S/u;

/** One line of user or server text: 1…`max` code points, not blank, no controls or bidi overrides. */
export function singleLine(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .refine((value) => HAS_VISIBLE.test(value), "must not be blank")
    .refine((value) => !CONTROL.test(value), "must not contain control characters or line breaks")
    .refine((value) => !BIDI_CONTROL.test(value), "must not contain bidi control characters");
}

/** Multi-line plain text (paragraphs): line breaks and tabs allowed, other controls rejected. */
export function multiLine(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .refine((value) => HAS_VISIBLE.test(value), "must not be blank")
    .refine(
      (value) => !CONTROL_EXCEPT_LINE_BREAKS.test(value),
      "must not contain control characters",
    )
    .refine((value) => !BIDI_CONTROL.test(value), "must not contain bidi control characters");
}

/** Text capped in UTF-8 bytes (storage caps), not characters. */
export function maxUtf8Bytes(schema: z.ZodString, maxBytes: number) {
  return schema.refine(
    (value) => utf8ByteLength(value) <= maxBytes,
    `must be at most ${maxBytes} bytes of UTF-8 text`,
  );
}

// ── People and contact ────────────────────────────────────────────────────────────────────────

export const PersonName = singleLine(80);

/** An email address (Zod's practical pattern); the ownership check compares it case-insensitively. */
export const Email = z.email().max(254);

/**
 * LLM-facing email: the same check, but a short JSON Schema pattern instead of Zod's long one
 * (prompt tokens; U4).
 */
export const LlmEmail = z
  .string()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "must be an email address")
  .refine((value) => Email.safeParse(value).success, "must be a valid email address");

/**
 * A phone number as people type it (`+1 (555) 010-0199`): 7–15 digits (the E.164 maximum),
 * with spaces, dots, dashes, brackets and a leading `+`. No phone library (bundle size).
 */
export const Phone = z
  .string()
  .max(24)
  .regex(/^\+?[0-9 ().-]+$/, "may contain only digits, spaces, ( ) . - and a leading +")
  .refine((value) => {
    const digits = value.replace(/\D/g, "").length;
    return digits >= 7 && digits <= 15;
  }, "must have 7 to 15 digits");

/** Contact details for a booking. `phone` is `null` when not given. */
export const Contact = z.strictObject({ name: PersonName, email: Email, phone: Phone.nullable() });
export type Contact = z.infer<typeof Contact>;

// ── Money ─────────────────────────────────────────────────────────────────────────────────────

let knownCurrencies: ReadonlySet<string> | undefined;
export const Currency = z
  .string()
  .regex(/^[A-Z]{3}$/, "must be an ISO 4217 code such as `USD`")
  .refine((code) => {
    knownCurrencies ??= new Set(Intl.supportedValuesOf("currency"));
    return knownCurrencies.has(code);
  }, "is not a known ISO 4217 currency");

/**
 * An amount in minor units of the tenant's currency (cents for USD; the DB's `*_cents` columns).
 * REST and stored values use minor units; LLM tool fields use whole major units (U4).
 */
export const MinorUnits = z.int().min(0);

/** An amount in whole major units of the tenant's currency, for LLM tool fields (U4). */
export const WholeUnits = z.int().min(0);

// ── Media and places (portfolio-realistic catalog, owner 2026-12-08) ──────────────────────────

const PATH_SEGMENT = "[A-Za-z0-9_][A-Za-z0-9._~-]*";
/** A root-relative static path such as `/media/listings/maple/1-1920.webp` (no `..`, no `//`). */
const ROOT_RELATIVE_PATH = new RegExp(`^(?:/${PATH_SEGMENT})+$`);
/**
 * An absolute `https:` URL with a dotted host name: no credentials, IP literal, port, fragment,
 * whitespace or backslash. Query strings are allowed (image CDNs size images with them).
 */
const HTTPS_URL =
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%-]*)*(?:\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?$/;

/**
 * A media URL: a root-relative static path or an `https:` URL. Everything else is rejected,
 * including `javascript:`, `data:`, `http:`, protocol-relative `//host` and path traversal.
 */
export const MediaUrl = z
  .string()
  .max(2048)
  .refine(
    (value) => ROOT_RELATIVE_PATH.test(value) || HTTPS_URL.test(value),
    "must be a root-relative path such as `/media/…` or an https:// URL",
  );

/**
 * An absolute `https:` link with the same safety rules as `MediaUrl` (no credentials, IP, port,
 * fragment, whitespace or backslash), for links shown to visitors such as photo credits.
 */
export const HttpsUrl = z
  .string()
  .max(2048)
  .refine((value) => HTTPS_URL.test(value), "must be an https:// URL");

/**
 * Who made a photo or clip and where it came from, rendered as visible attribution (owner,
 * 2026-12-08: the Unsplash and Coverr APIs require it). `null` on the media when no credit is
 * needed, e.g. a client's own photos.
 */
export const MediaCredit = z
  .strictObject({
    /** The photographer or videographer; `null` when the source lists none. */
    authorName: singleLine(80).nullable(),
    /** Their profile page (with any referral parameters the source requires). */
    authorUrl: HttpsUrl.nullable(),
    /** e.g. `Unsplash` or `Coverr`. */
    sourceName: singleLine(40),
    sourceUrl: HttpsUrl,
  })
  .refine((credit) => credit.authorUrl === null || credit.authorName !== null, {
    message: "an author link needs an author name",
    path: ["authorUrl"],
  });
export type MediaCredit = z.infer<typeof MediaCredit>;

/** One responsive source for an image: a `<picture>` `<source>` entry. */
export const MediaVariant = z.strictObject({
  url: MediaUrl,
  /** Intrinsic width in pixels (the `w` descriptor in `srcset`). */
  width: z.int().min(1).max(10_000),
  type: z.enum(IMAGE_TYPES),
});
export type MediaVariant = z.infer<typeof MediaVariant>;

/**
 * An image with its text alternative and, when known, its intrinsic size (avoids layout shift).
 * `url` is a format every browser and link preview can show (WebP or JPEG); `variants` add
 * responsive sizes and formats (U3). External images may have no variants.
 */
export const MediaImage = z
  .strictObject({
    url: MediaUrl,
    alt: singleLine(160),
    width: z.int().min(1).max(10_000).nullable(),
    height: z.int().min(1).max(10_000).nullable(),
    variants: z.array(MediaVariant).max(LIMITS.imageVariants),
    credit: MediaCredit.nullable(),
  })
  .refine(
    (image) =>
      new Set(image.variants.map((variant) => `${variant.type} ${variant.width}`)).size ===
      image.variants.length,
    { message: "must not repeat a format and width", path: ["variants"] },
  );
export type MediaImage = z.infer<typeof MediaImage>;

/** A short walkthrough clip with its poster frame (served with `preload="none"`, muted). */
export const MediaVideo = z.strictObject({
  url: MediaUrl,
  posterUrl: MediaUrl,
  alt: singleLine(160),
  durationSec: z.int().min(1).max(600).nullable(),
  credit: MediaCredit.nullable(),
});
export type MediaVideo = z.infer<typeof MediaVideo>;

/** ISO 3166-1 alpha-2 country code. */
export const CountryCode = z.string().regex(/^[A-Z]{2}$/, "must be an ISO 3166-1 alpha-2 code");

/** A display address. Demo listings use fictional street addresses in real places. */
export const Location = z.strictObject({
  /** Display line, e.g. `Park Slope, Brooklyn, NY`. */
  label: singleLine(80),
  addressLine: singleLine(120).nullable(),
  /** Neighborhood or district. */
  area: singleLine(60).nullable(),
  /** City or town. */
  locality: singleLine(60),
  /** State, province or county. */
  region: singleLine(60).nullable(),
  postalCode: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/, "must be a postal code")
    .nullable(),
  countryCode: CountryCode,
});
export type Location = z.infer<typeof Location>;

// ── Collections ───────────────────────────────────────────────────────────────────────────────

/** A cursor page of items (`nextCursor` is `null` on the last page). */
export function page<T extends z.ZodType>(item: T, maxItems: number = LIMITS.pageSize) {
  return z.strictObject({ items: z.array(item).max(maxItems), nextCursor: Cursor.nullable() });
}

/** `{ ok: true }`, for endpoints with nothing else to return. */
export const Ok = z.strictObject({ ok: z.literal(true) });
export type Ok = z.infer<typeof Ok>;
