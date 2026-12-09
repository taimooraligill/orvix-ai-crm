import landing from "virtual:orvix-landing";
import {
  buttonVariants,
  Separator,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  ThemeSwitch,
} from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import { type RefObject, useRef } from "react";
import { NAV_SECTIONS } from "../landing/anchors";
import { SectionLink } from "./agency";

/**
 * The agency's mobile menu (below 1024 px; 1.6 gate deviation 1): an end-side sheet with the
 * landing's section links, the theme switch and "Open the demo". Choosing a section closes the
 * sheet and focuses that section's heading, so focus doesn't return to the menu button then;
 * Esc or the close button returns it.
 */
export default function AgencyMenu({
  open,
  onOpenChange,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: RefObject<HTMLButtonElement | null>;
}) {
  const navigated = useRef(false);
  const row =
    "flex min-h-11 w-full items-center rounded-control px-3 font-[560] text-foreground text-ui no-underline hover:bg-neutral-3";
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) navigated.current = false;
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="end"
        closeLabel="Close menu"
        finalFocus={() => (navigated.current ? false : (returnFocus.current ?? true))}
      >
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        <nav aria-label="Sections">
          <ul className="grid gap-0.5">
            {NAV_SECTIONS.map((key) => (
              <li key={key}>
                <SectionLink
                  section={key}
                  className={row}
                  onNavigate={() => {
                    navigated.current = true;
                    onOpenChange(false);
                  }}
                >
                  {landing.landing.sections[key].label}
                </SectionLink>
              </li>
            ))}
          </ul>
        </nav>
        <Separator />
        <div className="flex min-h-11 items-center justify-between gap-3 px-3 text-ui">
          <span id="agency-menu-mode">Dark mode</span>
          <ThemeSwitch label="Dark mode" />
        </div>
        <Link
          to="/app/pipeline"
          className={buttonVariants({ variant: "primary", className: "w-full" })}
          onClick={() => {
            navigated.current = true;
            onOpenChange(false);
          }}
        >
          {landing.copy.hero.primaryAction}
        </Link>
      </SheetContent>
    </Sheet>
  );
}
