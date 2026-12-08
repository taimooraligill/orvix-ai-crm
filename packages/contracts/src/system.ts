import * as z from "zod";
import { MembershipRole } from "./enums";
import { Ok, PersonName, Slug, singleLine, UserId, Uuid } from "./primitives";
import { Instant } from "./time";

/** System and session contracts. */

/** `GET /api/health` (deferred from 0.4). */
export const HealthResponse = z.strictObject({ ok: z.literal(true) });
export type HealthResponse = z.infer<typeof HealthResponse>;

/** `GET /api/warm`: wakes Neon and the HNSW index on intent (never a cron). */
export const WarmResponse = Ok;
export type WarmResponse = z.infer<typeof WarmResponse>;

/** `POST /api/sandbox/reset`: deletes the guest's sandbox; the next write starts a fresh one. */
export const SandboxResetResponse = Ok;
export type SandboxResetResponse = z.infer<typeof SandboxResetResponse>;

/**
 * `GET /api/me`. Without a session yet, `session` is `null` (a normal state for a first visit,
 * not an error). Guests have no membership row, so their role is `guest`.
 */
export const MeResponse = z.strictObject({
  session: z
    .strictObject({
      user: z.strictObject({
        id: UserId,
        isAnonymous: z.boolean(),
        name: PersonName.nullable(),
      }),
      role: z.union([z.literal("guest"), MembershipRole]),
      tenant: z.strictObject({
        id: Uuid,
        verticalKey: Slug,
        displayName: singleLine(80),
        /** A guest's private copy; `false` for the seed tenant before the guest's first write. */
        isSandbox: z.boolean(),
        /** Sandbox expiry (24 h); `null` otherwise. */
        expiresAt: Instant.nullable(),
      }),
    })
    .nullable(),
});
export type MeResponse = z.infer<typeof MeResponse>;
