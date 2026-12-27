/** True in dev and in `ORVIX_PREVIEW=1` builds; `/__preview/*` code is dropped otherwise (ADR-0016). */
declare const __ORVIX_PREVIEW__: boolean;

/**
 * ADR-0018 D4: the chat composer works (dev and `ORVIX_PREVIEW=1` builds, answered by the MSW
 * agent). `false` in production until 3.6 wires the chat API, so the landing keeps 1.7's samples.
 */
declare const __ORVIX_CHAT_COMPOSER__: boolean;

/**
 * ADR-0011 "Client (1.9b)": the workspace opens its realtime socket (dev and `ORVIX_PREVIEW=1`
 * builds, answered by MSW's `ws.link()`). `false` in production until 2.13 adds `/api/realtime`.
 */
declare const __ORVIX_REALTIME__: boolean;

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

declare module "virtual:orvix-catalog" {
  /** Each vertical's catalog spec, by vertical key (ADR-0020 U1). Imported by the catalog page only. */
  const catalog: Readonly<Record<string, import("./catalog/spec").CatalogSpec>>;
  export default catalog;
}

declare module "virtual:orvix-calendar" {
  /** Each vertical's calendar spec, by vertical key (ADR-0021 §15). Imported by the calendar page only. */
  const calendar: Readonly<Record<string, import("./calendar/spec").CalendarSpec>>;
  export default calendar;
}

declare module "virtual:orvix-landing" {
  /** Agency landing copy and the featured verticals' showcase (ADR-0017 "Revision 1.7"). */
  const landing: import("./landing/types").LandingData;
  export default landing;
}
