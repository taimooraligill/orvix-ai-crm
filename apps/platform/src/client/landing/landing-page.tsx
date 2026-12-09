import registry from "virtual:orvix-brands";
import landing from "virtual:orvix-landing";
import { BrandScope, buttonVariants, Logo, StatusBadge } from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import ArrowRight from "lucide-react/icons/arrow-right";
import BadgeCheck from "lucide-react/icons/badge-check";
import CalendarRange from "lucide-react/icons/calendar-range";
import Check from "lucide-react/icons/check";
import ChevronDown from "lucide-react/icons/chevron-down";
import Palette from "lucide-react/icons/palette";
import Quote from "lucide-react/icons/quote";
import { type ReactNode, useEffect, useState } from "react";
import { AgencyLayout, SectionLink } from "../shell/agency";
import { agencyBrand, brandByKey, term } from "../shell/brands";
import { useDocumentTitle } from "../shell/hooks";
import { type LandingSection, SECTION_IDS } from "./anchors";
import { ListingCard } from "./assistant-preview";
import { HeroAssistant } from "./hero-assistant";
import type { ProofMetric } from "./types";

/**
 * The agency landing page (PLAN 1.7; prerendered, ADR-0017 "Revision 1.7"): hero with the
 * assistant slot, proof strip, how it works, the demo showcase, questions and a closing call to
 * action. Copy comes from `agency/` (`virtual:orvix-landing`), within the design-system §12 limits.
 * One glowing action per view: the hero's "Open the demo".
 */

const { copy, landing: page, showcase } = landing;
const PROOF_ICONS = [Quote, CalendarRange, BadgeCheck, Palette];

export function LandingPage() {
  useDocumentTitle(page.seo.title);
  const featured = showcase[0];
  return (
    <AgencyLayout>
      <Hero>{featured ? <HeroAssistant showcase={featured} /> : null}</Hero>
      <Proof />
      <HowItWorks />
      {featured ? <Showcase /> : null}
      <Questions />
      <ClosingCta />
    </AgencyLayout>
  );
}

function Hero({ children }: { children: ReactNode }) {
  return (
    <section
      aria-labelledby="hero-title"
      className="grid items-center gap-10 pt-10 pb-16 md:pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:pt-20 lg:pb-24"
    >
      <div className="grid content-start gap-6">
        {copy.hero.eyebrow ? <p className="eyebrow m-0 text-link">{copy.hero.eyebrow}</p> : null}
        <h1
          id="hero-title"
          tabIndex={-1}
          className="display m-0 max-w-[18ch] text-foreground text-hero outline-none"
        >
          {copy.hero.headline}
        </h1>
        <p className="m-0 max-w-[48ch] text-lede text-muted-foreground">{copy.hero.subhead}</p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/app/pipeline"
            data-glow=""
            className={buttonVariants({ variant: "primary", size: "lg" })}
          >
            {copy.hero.primaryAction}
            <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
          {copy.hero.secondaryAction ? (
            <SectionLink
              section="how"
              className={buttonVariants({ variant: "smoked", size: "lg" })}
            >
              {copy.hero.secondaryAction}
            </SectionLink>
          ) : null}
        </div>
        <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-muted-foreground text-small">
          {page.trust.map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <Check aria-hidden="true" className="size-4 text-link" />
              {item}
            </li>
          ))}
        </ul>
      </div>
      {children}
    </section>
  );
}

function SectionHead({ section }: { section: LandingSection }) {
  const head = page.sections[section];
  const id = SECTION_IDS[section];
  return (
    <div className="grid max-w-[44rem] gap-3">
      <p className="eyebrow m-0 text-link">{head.label}</p>
      <h2
        id={`${id}-title`}
        tabIndex={-1}
        className="display m-0 scroll-mt-28 text-foreground text-section outline-none"
      >
        {head.headline}
      </h2>
      {head.lede ? <p className="m-0 text-lede text-muted-foreground">{head.lede}</p> : null}
    </div>
  );
}

function Section({ section, children }: { section: LandingSection; children: ReactNode }) {
  const id = SECTION_IDS[section];
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid gap-8 border-border border-t py-16 md:gap-10 lg:py-24"
    >
      <SectionHead section={section} />
      {children}
    </section>
  );
}

/** Preview builds only (`?proof=sample`): the metric tiles with sample values, labelled Demo (D6). */
const SAMPLE_METRICS: ProofMetric[] = [
  { value: "0", label: "Double bookings", detail: "Sample: concurrent booking test" },
  { value: "100%", label: "Answers with sources", detail: "Sample: evaluation run" },
  { value: "1.2 s", label: "Time to first word", detail: "Sample: median, live models" },
];

function useMetrics(): { metrics: ProofMetric[]; sample: boolean } {
  // Applied after hydration, so the prerendered page and the first client render agree.
  const [sample, setSample] = useState(false);
  useEffect(() => {
    if (__ORVIX_PREVIEW__ && new URLSearchParams(location.search).get("proof") === "sample") {
      setSample(true);
    }
  }, []);
  return sample ? { metrics: SAMPLE_METRICS, sample } : { metrics: landing.metrics, sample };
}

function Proof() {
  const { metrics, sample } = useMetrics();
  return (
    <Section section="proof">
      <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {copy.valueProps.map((prop, i) => {
          const Icon = PROOF_ICONS[i % PROOF_ICONS.length] ?? Check;
          return (
            <li
              key={prop.title}
              className="card grid grid-cols-[auto_minmax(0,1fr)] content-start items-start gap-x-4 gap-y-1.5 p-5 sm:grid-cols-1 sm:gap-y-3"
            >
              <span
                aria-hidden="true"
                className="row-span-2 grid size-10 place-items-center rounded-capsule bg-soft text-soft-foreground sm:row-span-1 [&_svg]:size-5"
              >
                <Icon />
              </span>
              <h3 className="m-0 self-center font-[650] text-foreground text-lede sm:self-auto">
                {prop.title}
              </h3>
              <p className="m-0 text-muted-foreground text-ui">{prop.body}</p>
            </li>
          );
        })}
      </ul>
      {metrics.length > 0 ? (
        <div className="grid gap-3">
          {sample ? (
            <StatusBadge tone="demo" className="justify-self-start">
              Demo · sample values
            </StatusBadge>
          ) : null}
          <dl className="m-0 grid gap-4 sm:grid-cols-3">
            {metrics.map((metric) => (
              <div key={metric.label} className="card grid gap-1 p-5">
                <dt className="text-muted-foreground text-small">{metric.label}</dt>
                <dd className="kpi m-0 text-foreground">{metric.value}</dd>
                <dd className="m-0 text-caption text-muted-foreground">{metric.detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </Section>
  );
}

function HowItWorks() {
  return (
    <Section section="how">
      <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {page.steps.map((step, i) => (
          <li
            key={step.title}
            className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-1.5 sm:grid-cols-1 sm:gap-y-3"
          >
            <span
              aria-hidden="true"
              className="row-span-2 grid size-10 place-items-center rounded-capsule border border-border bg-surface font-[650] text-foreground text-ui tabular-nums shadow-card sm:row-span-1"
            >
              {i + 1}
            </span>
            <h3 className="m-0 self-center font-[650] text-foreground text-lede sm:self-auto">
              {step.title}
            </h3>
            <p className="m-0 text-muted-foreground text-ui">{step.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Showcase() {
  const agency = agencyBrand(registry);
  return (
    <Section section="demo">
      {showcase.map((vertical) => {
        const brand = brandByKey(registry, vertical.key);
        return (
          <BrandScope
            key={vertical.key}
            preset={vertical.key}
            className="card grid gap-6 p-5 md:p-7 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] lg:items-center lg:gap-10"
          >
            <div className="grid content-start gap-4">
              <div className="flex flex-wrap items-center gap-3">
                {brand ? <Logo brand={brand.logo} size={28} /> : null}
                <StatusBadge tone="demo">Demo</StatusBadge>
              </div>
              <p className="m-0 text-muted-foreground text-ui">
                {vertical.name} is a fictional client of {agency.name}. Its workspace runs the full
                system: pipeline,{" "}
                {brand ? term(brand, "catalogItem").toLocaleLowerCase(vertical.locale) : "catalog"},
                knowledge, calendar and insights.
              </p>
              <div>
                <Link to="/app/pipeline" className={buttonVariants({ variant: "primary" })}>
                  {copy.hero.primaryAction}
                  <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
                </Link>
              </div>
            </div>
            {vertical.listings.length > 0 ? (
              <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2">
                {vertical.listings.map((listing) => (
                  <li key={listing.key} className="grid">
                    <ListingCard listing={listing} />
                  </li>
                ))}
              </ul>
            ) : null}
          </BrandScope>
        );
      })}
    </Section>
  );
}

function Questions() {
  return (
    <Section section="faq">
      <div className="card grid divide-y divide-border overflow-hidden">
        {copy.faq.map((item) => (
          <details key={item.question} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-[600] text-foreground text-ui marker:hidden hover:bg-neutral-2 [&::-webkit-details-marker]:hidden">
              {item.question}
              <ChevronDown
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--d2) ease-standard group-open:rotate-180"
              />
            </summary>
            <p className="m-0 max-w-[68ch] px-5 pb-5 text-muted-foreground text-ui">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </Section>
  );
}

function ClosingCta() {
  return (
    <section
      aria-labelledby="closing-title"
      className="card my-8 grid justify-items-start gap-5 p-7 md:p-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
    >
      <h2 id="closing-title" className="display m-0 text-foreground text-section">
        {copy.cta.headline}
      </h2>
      <Link to="/app/pipeline" className={buttonVariants({ variant: "primary", size: "lg" })}>
        {copy.cta.action}
        <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
      </Link>
    </section>
  );
}
