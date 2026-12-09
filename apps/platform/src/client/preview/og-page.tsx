import registry from "virtual:orvix-brands";
import landing from "virtual:orvix-landing";
import { AmbientLight, BrandScope, Logo, StatusBadge } from "@orvix-ai-crm/ui";
import { agencyBrand, brandByKey } from "../shell/brands";

/**
 * `/__preview/og` (preview builds only): the 1200×630 Open Graph composition (ADR-0017 "Revision
 * 1.7" §5). Captured locally with Playwright into `agency/assets/og.png`, which the build emits as
 * `/og.png`. Copy comes from the agency config; the snippet is the featured vertical's first replay
 * exchange, labelled.
 */
export function OgPage() {
  const agency = agencyBrand(registry);
  const featured = landing.showcase[0];
  const vertical = featured ? brandByKey(registry, featured.key) : undefined;
  const exchange = featured?.scenarios[0]?.messages.slice(0, 2) ?? [];
  const text = (parts: (typeof exchange)[number]["parts"]) =>
    parts.map((p, i) =>
      "text" in p ? (
        // biome-ignore lint/suspicious/noArrayIndexKey: static replay text
        <span key={i}>{p.text}</span>
      ) : (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: static replay text
          key={i}
          className="ms-0.5 inline-grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-capsule bg-soft px-1 align-[0.1em] font-[650] text-[0.6875rem] text-soft-foreground leading-none"
        >
          {p.cite}
        </span>
      ),
    );
  return (
    <div
      data-og=""
      className="relative isolate grid h-[630px] w-[1200px] grid-cols-[1.1fr_1fr] items-center gap-12 overflow-hidden bg-canvas px-[72px]"
    >
      <AmbientLight aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" />
      <div className="grid content-center gap-6">
        <Logo brand={agency.logo} size={34} />
        <p className="eyebrow m-0 text-link">{landing.copy.hero.eyebrow}</p>
        <h1 className="display m-0 text-[64px] text-foreground leading-[1.04]">
          {landing.copy.hero.headline}
        </h1>
        <p className="m-0 text-[20px] text-muted-foreground">{landing.landing.trust.join(" · ")}</p>
      </div>
      {featured && vertical ? (
        <BrandScope preset={featured.key} className="panel grid gap-3 p-5">
          <div className="flex items-center gap-2.5">
            <Logo brand={vertical.logo} variant="tile" size={26} />
            <span className="flex-1 font-[650] text-ui">{featured.name}</span>
            <StatusBadge tone="demo">Demo</StatusBadge>
            <StatusBadge tone="replay">Replay</StatusBadge>
          </div>
          {exchange.map((message, i) => (
            <p
              // biome-ignore lint/suspicious/noArrayIndexKey: static replay
              key={i}
              className={
                message.role === "user"
                  ? "m-0 justify-self-end rounded-surface bg-primary px-3.5 py-2.5 text-primary-foreground text-ui"
                  : "m-0 line-clamp-4 rounded-surface border border-border bg-surface-2 px-3.5 py-2.5 text-foreground text-ui"
              }
            >
              {text(message.parts)}
            </p>
          ))}
        </BrandScope>
      ) : null}
    </div>
  );
}
