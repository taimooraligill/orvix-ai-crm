import registry from "virtual:orvix-brands";
import { AmbientLight, buttonVariants, Logo, SkipLink, ThemeSwitch } from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import ArrowRight from "lucide-react/icons/arrow-right";
import type { ReactNode } from "react";
import { agencyBrand } from "./brands";
import { useDocumentTitle } from "./hooks";

/**
 * The agency layout (design-system §3, ADR-0017 §4): Orvix chrome on the page-level `agency`
 * scope. A top bar (logo, theme switch, "Open the demo"), the main region and a footer. The landing
 * page (1.7) fills it and gains section links; its mobile menu arrives with them.
 */

export function AgencyLayout({ children }: { children: ReactNode }) {
  const agency = agencyBrand(registry);
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
      <SkipLink />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 md:px-6">
        <Link to="/" className="shrink-0 whitespace-nowrap rounded-control py-1">
          <Logo brand={agency.logo} size={24} />
        </Link>
        <div className="flex items-center gap-2.5 sm:gap-3">
          <ThemeSwitch />
          <Link to="/app/pipeline" className={buttonVariants({ variant: "smoked", size: "sm" })}>
            Open the demo
          </Link>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        data-view=""
        className="mx-auto w-full max-w-6xl flex-1 px-4 outline-none md:px-6"
      >
        {children}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 py-8 text-caption text-muted-foreground md:px-6">
        © {new Date().getFullYear()} {agency.name}. Every name, listing and booking in the demo is
        fictional.
      </footer>
    </div>
  );
}

/** `/` until the landing page (1.7, prerendered) replaces it. */
export function LandingPlaceholder() {
  const agency = agencyBrand(registry);
  useDocumentTitle(agency.name);
  return (
    <AgencyLayout>
      <section className="grid min-h-[62dvh] content-center gap-6 py-12">
        <h1 tabIndex={-1} className="display max-w-[16ch] text-hero text-foreground outline-none">
          {agency.name}
        </h1>
        <p className="max-w-[52ch] text-lede text-muted-foreground">
          An AI booking assistant and CRM, demonstrated on a fictional client with sample data.
        </p>
        <div>
          <Link
            to="/app/pipeline"
            data-glow=""
            className={buttonVariants({ variant: "primary", size: "lg" })}
          >
            Open the demo
            <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
        </div>
      </section>
    </AgencyLayout>
  );
}
