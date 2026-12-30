import registry from "virtual:orvix-brands";
import landing from "virtual:orvix-landing";
import { AmbientLight, buttonVariants, Logo, SkipLink, ThemeSwitch } from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import Menu from "lucide-react/icons/menu";
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { NAV_SECTIONS, revealSection, SECTION_IDS } from "../landing/anchors";
import { agencyBrand } from "./brands";
import { PUBLIC_COLUMN } from "./frame";

/**
 * The agency layout (design-system §3, ADR-0017 §4 and "Revision 1.7"): Orvix chrome on the
 * page-level `agency` scope. A floating glass top bar with the landing's section links (from
 * 1024 px), the theme switch and "Open the demo"; below 1024 px a menu button opens an end-side
 * sheet (1.6 gate deviation 1), loaded on first use. The main region and a footer follow.
 */

const AgencyMenu = lazy(() => import("./agency-menu"));
const prefetchMenu = () => void import("./agency-menu");

const navLink =
  "inline-flex min-h-9 items-center rounded-capsule px-3 font-[560] text-muted-foreground text-ui no-underline transition-[color,background-color,border-color] duration-(--d1) ease-standard hover:bg-neutral-3 hover:text-foreground";

export function SectionLink({
  section,
  className,
  onNavigate,
  children,
}: {
  section: (typeof NAV_SECTIONS)[number];
  className?: string;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const id = SECTION_IDS[section];
  return (
    <Link
      to="/"
      hash={id}
      hashScrollIntoView={false}
      resetScroll={false}
      className={className}
      onClick={() => {
        onNavigate?.();
        revealSection(id);
      }}
    >
      {children}
    </Link>
  );
}

export function AgencyLayout({ children }: { children: ReactNode }) {
  const agency = agencyBrand(registry);
  const { sections } = landing.landing;
  const [menu, setMenu] = useState(false);
  const [menuLoaded, setMenuLoaded] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Preview builds only (the RTL sanity check, like the workspace's `?dir=rtl`): applied to <html>
  // after hydration, so the prerendered markup and the first client render still agree.
  useEffect(() => {
    if (__ORVIX_PREVIEW__ && new URLSearchParams(location.search).get("dir") === "rtl") {
      document.documentElement.dir = "rtl";
    }
  }, []);
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
      <SkipLink />
      <header className="sticky top-0 z-40 px-3 pt-3">
        <div className="glass mx-auto flex w-full max-w-6xl items-center gap-3 rounded-panel py-2 ps-4 pe-2 shadow-float sm:ps-5">
          <Link
            to="/"
            className="shrink-0 whitespace-nowrap rounded-control py-1 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
          >
            <Logo brand={agency.logo} size={24} />
          </Link>
          <nav aria-label="Sections" className="ms-4 hidden flex-1 lg:block">
            <ul className="flex items-center gap-0.5">
              {NAV_SECTIONS.map((key) => (
                <li key={key}>
                  <SectionLink section={key} className={navLink}>
                    {sections[key].label}
                  </SectionLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ms-auto flex items-center gap-2 sm:gap-2.5">
            <ThemeSwitch className="hidden sm:inline-flex" />
            <Link
              to="/app/pipeline"
              className={buttonVariants({
                variant: "smoked",
                size: "sm",
                className: "max-sm:hidden",
              })}
            >
              {landing.copy.hero.primaryAction}
            </Link>
            <button
              ref={menuButton}
              type="button"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={menu}
              onPointerEnter={prefetchMenu}
              onFocus={prefetchMenu}
              onClick={() => {
                setMenuLoaded(true);
                setMenu(true);
              }}
              className={buttonVariants({ variant: "ghost", size: "icon", className: "lg:hidden" })}
            >
              <Menu aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      {menuLoaded ? (
        <Suspense fallback={null}>
          <AgencyMenu open={menu} onOpenChange={setMenu} returnFocus={menuButton} />
        </Suspense>
      ) : null}
      <main id="main" tabIndex={-1} data-view="" className={`${PUBLIC_COLUMN} flex-1 outline-none`}>
        {children}
      </main>
      <footer className="mx-auto mt-8 grid w-full max-w-6xl gap-3 border-border border-t px-4 py-8 text-caption text-muted-foreground md:flex md:items-center md:justify-between md:px-6">
        <Logo brand={agency.logo} size={20} />
        <p>
          © {landing.buildYear} {agency.name}. Every name, listing and booking in the demo is
          fictional.
        </p>
      </footer>
    </div>
  );
}
