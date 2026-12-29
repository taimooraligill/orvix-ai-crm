import {
  Avatar,
  Dock,
  DockItem,
  DockList,
  IconButton,
  Separator,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import Ellipsis from "lucide-react/icons/ellipsis";
import Palette from "lucide-react/icons/palette";
import Search from "lucide-react/icons/search";
import Sparkles from "lucide-react/icons/sparkles";
import { type ReactNode, useRef, useState } from "react";
import { PHONE_TOP_BAR } from "./frame";
import { NAV, type NavEntry } from "./nav";
import { AgencyChip, BrandTile } from "./rail";
import { sandboxStatus } from "./session";
import { useWorkspace } from "./workspace";

/**
 * Phones (< 768 px, ADR-0017 D4): a compact top bar (brand, search, assistant) and the
 * floating dock with four destinations plus More, a start-side sheet holding everything else.
 */

export function MobileTopBar() {
  const { brand, openCommand, setPanel } = useWorkspace();
  return (
    <div className={PHONE_TOP_BAR}>
      <BrandTile brand={brand} size={34} />
      <span className="min-w-0 flex-1 truncate font-[650] text-ui">{brand.name}</span>
      <IconButton label="Search" onClick={openCommand} aria-haspopup="dialog">
        <Search aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Ask the assistant"
        onClick={() => setPanel("ai", true)}
        aria-haspopup="dialog"
      >
        <Sparkles aria-hidden="true" />
      </IconButton>
    </div>
  );
}

function SheetRow({
  icon,
  children,
  to,
  onClick,
}: {
  icon: ReactNode;
  children: ReactNode;
  /** A link destination; otherwise the row is a button. */
  to?: "/" | NavEntry["to"];
  onClick?: () => void;
}) {
  const className =
    "flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-foreground text-ui no-underline hover:bg-neutral-3 aria-[current=page]:bg-soft aria-[current=page]:font-[620] aria-[current=page]:text-soft-foreground [&_svg]:size-[18px]";
  const content = (
    <>
      <span aria-hidden="true" className="grid w-6 place-items-center">
        {icon}
      </span>
      {children}
    </>
  );
  return to ? (
    <Link to={to} className={className} onClick={onClick}>
      {content}
    </Link>
  ) : (
    <button type="button" className={className} onClick={onClick}>
      {content}
    </button>
  );
}

export function MobileDock() {
  const { brand, agency, session, openCommand, setPanel } = useWorkspace();
  const [more, setMore] = useState(false);
  // A link in the More sheet navigates and the new page's heading takes focus, so the closing
  // sheet mustn't send focus back to the More button.
  const navigated = useRef(false);
  const close = (run?: () => void) => () => {
    navigated.current = run === undefined;
    setMore(false);
    run?.();
  };
  return (
    <>
      <Dock label="Primary">
        <DockList>
          {NAV.filter((n) => n.dock).map((n) => {
            const Icon = n.icon;
            return (
              <li key={n.id}>
                <DockItem icon={<Icon />} label={n.label(brand)} render={<Link to={n.to} />} />
              </li>
            );
          })}
          <li>
            <DockItem
              icon={<Ellipsis />}
              label="More"
              aria-haspopup="dialog"
              aria-expanded={more}
              onClick={() => {
                navigated.current = false;
                setMore(true);
              }}
            />
          </li>
        </DockList>
      </Dock>
      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent side="start" closeLabel="Close menu" finalFocus={() => !navigated.current}>
          <SheetHeader>
            <SheetTitle>{brand.name}</SheetTitle>
          </SheetHeader>
          <nav aria-label="All pages">
            <ul className="grid gap-0.5">
              {NAV.map((n) => {
                const Icon = n.icon;
                return (
                  <li key={n.id}>
                    <SheetRow icon={<Icon />} to={n.to} onClick={close()}>
                      {n.label(brand)}
                    </SheetRow>
                  </li>
                );
              })}
            </ul>
          </nav>
          <Separator />
          <div className="grid gap-0.5">
            <SheetRow icon={<Search />} onClick={close(openCommand)}>
              Search
            </SheetRow>
            <SheetRow icon={<Sparkles />} onClick={close(() => setPanel("ai", true))}>
              Ask the assistant
            </SheetRow>
            <SheetRow icon={<Palette />} onClick={close(() => setPanel("appearance", true))}>
              Appearance
            </SheetRow>
          </div>
          <Separator />
          <div className="flex items-center gap-3 px-1">
            <Avatar name="Guest" size="sm" />
            <span className="grid min-w-0">
              <span className="truncate font-[620] text-small">Guest workspace</span>
              <span className="truncate text-caption text-muted-foreground">
                {sandboxStatus(session.tenant.expiresAt, session.tenant.isSandbox)}
              </span>
            </span>
          </div>
          <SheetRow icon={<AgencyChip agency={agency} />} to="/" onClick={close()}>
            Built by {agency.name}
          </SheetRow>
        </SheetContent>
      </Sheet>
    </>
  );
}
