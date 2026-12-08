/**
 * @orvix-ai-crm/contracts: Zod schemas for every API payload, tool input/output, chat part and
 * realtime event (ADR-0014). The single source of every wire shape.
 *
 * Client code (landing page, widget) imports this entry point with `import type` only, and runtime
 * constants from `@orvix-ai-crm/contracts/values`, which never imports Zod (U2). Server code
 * validates requests here, once, where untrusted data comes in.
 */
export const PACKAGE_NAME = "@orvix-ai-crm/contracts";

export * from "./booking";
export * from "./calendar";
export * from "./catalog";
export * from "./chat";
export * from "./endpoints";
export * from "./enums";
export * from "./errors";
export * from "./insights";
export * from "./knowledge";
export * from "./leads";
export * from "./llm-schema";
export * from "./primitives";
export * from "./realtime";
export * from "./system";
export * from "./time";
export * from "./tools";
export * from "./values";
