/** True in dev and in `ORVIX_PREVIEW=1` builds; `/__preview/*` code is dropped otherwise (ADR-0016). */
declare const __ORVIX_PREVIEW__: boolean;

declare module "virtual:orvix-theme.css";

declare module "virtual:orvix-font-report" {
  /** Bytes per Fontsource file stem (preview builds only; empty in production). */
  const report: Readonly<Record<string, number>>;
  export default report;
}
