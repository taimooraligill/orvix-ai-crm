/** True in dev and in `ORVIX_PREVIEW=1` builds; `/__preview/*` code is dropped otherwise (ADR-0016). */
declare const __ORVIX_PREVIEW__: boolean;

declare module "virtual:orvix-theme.css";

declare module "virtual:orvix-font-report" {
  /** Bytes per Fontsource file stem (preview builds only; empty in production). */
  const report: Readonly<Record<string, number>>;
  export default report;
}

declare module "virtual:orvix-brands" {
  /** The build-time brand registry (ADR-0017 U5): the agency first, then each vertical. */
  const brands: readonly import("./shell/brand-types").OrvixBrand[];
  export default brands;
}

declare module "virtual:orvix-landing" {
  /** Agency landing copy and the featured verticals' showcase (ADR-0017 "Revision 1.7"). */
  const landing: import("./landing/types").LandingData;
  export default landing;
}
