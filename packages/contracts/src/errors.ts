import * as z from "zod";
import { SlotOffer } from "./booking";
import type { ErrorCode } from "./enums";
import { ERROR_CODES, ERROR_STATUS, LIMITS } from "./values";

/**
 * Every API error is an RFC 9457 problem (`application/problem+json`) with a `code` extension
 * (ADR-0014, U3). The status always equals `ERROR_STATUS[code]`, so clients can switch on `code`
 * alone. Strict objects: a stack trace or other stray field can never leak through the contract.
 */

const base = {
  /** Absolute URI: the request origin + `problemTypePath(code)`. */
  type: z.string().min(1).max(300),
  /** `ERROR_TITLE[code]`. */
  title: z.string().min(1).max(120),
  status: z.int().min(400).max(599),
  /** What went wrong this time, for developers; safe to show, never a stack trace. */
  detail: z.string().max(500).nullable(),
};

/** One validation failure: where (a path into the request) and what. */
export const ProblemIssue = z.strictObject({
  path: z.array(z.union([z.string(), z.int().min(0)])).max(12),
  message: z.string().min(1).max(300),
});

const DETAILED_CODES = ["VALIDATION_FAILED", "SLOT_TAKEN", "RATE_LIMITED", "UNAVAILABLE"] as const;
const PLAIN_CODES = ERROR_CODES.filter(
  (code): code is Exclude<ErrorCode, (typeof DETAILED_CODES)[number]> =>
    !(DETAILED_CODES as readonly string[]).includes(code),
);
const [firstPlain, ...otherPlain] = PLAIN_CODES;
if (firstPlain === undefined) throw new Error("no plain error codes");

const RetryAfterSec = z.int().min(1).max(86_400);

export const Problem = z
  .discriminatedUnion("code", [
    z.strictObject({ ...base, code: z.enum([firstPlain, ...otherPlain]) }),
    z.strictObject({
      ...base,
      code: z.literal("VALIDATION_FAILED"),
      issues: z.array(ProblemIssue).min(1).max(50),
    }),
    z.strictObject({
      ...base,
      code: z.literal("SLOT_TAKEN"),
      /** The nearest free slots for the same service and resource (PLAN C2.2). */
      alternatives: z.array(SlotOffer).max(LIMITS.slotAlternatives),
    }),
    z.strictObject({ ...base, code: z.literal("RATE_LIMITED"), retryAfterSec: RetryAfterSec }),
    z.strictObject({
      ...base,
      code: z.literal("UNAVAILABLE"),
      retryAfterSec: RetryAfterSec.nullable(),
    }),
  ])
  .refine((problem) => problem.status === ERROR_STATUS[problem.code], {
    message: "status must match ERROR_STATUS[code]",
    path: ["status"],
  });
export type Problem = z.infer<typeof Problem>;
export type ProblemIssue = z.infer<typeof ProblemIssue>;
