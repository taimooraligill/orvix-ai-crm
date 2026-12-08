/** Raw seed files per vertical key, from `plugins/vertical-seed.ts` (dev, preview and tests only). */
declare module "virtual:orvix-seed" {
  import type { SeedSource } from "@orvix-ai-crm/config";

  const seeds: Record<string, SeedSource>;
  export default seeds;
}
