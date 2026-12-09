import {
  Avatar,
  BrandScope,
  cn,
  Kbd,
  KbdGroup,
  Logo,
  Rail,
  RailItem,
  RailSection,
} from "@orvix-ai-crm/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import Palette from "lucide-react/icons/palette";
import PanelLeftClose from "lucide-react/icons/panel-left-close";
import PanelLeftOpen from "lucide-react/icons/panel-left-open";
import Search from "lucide-react/icons/search";
import type { ReactNode } from "react";
import { usePipelineEnv } from "../pipeline/api";
import { leadListQuery } from "../pipeline/queries";
import { pipelineBadge } from "../realtime/copy";
import type { OrvixBrand } from "./brand-types";
import { NAV, navEntry, SECTION_LABELS } from "./nav";
import { AssistantOrb } from "./panels";
import { sandboxStatus } from "./session";
import { type ShortcutAction, shortcutKeys } from "./shortcuts";
import { PANEL_IDS, useWorkspace } from "./workspace";

/**
 * The workspace rail (design-system §11): brand header, Ask the assistant (⌘J), Search (⌘K), the
 * grouped pages, Appearance, collapse, the guest profile and a link back to the agency, drawn in a
 * nested `agency` scope (so scopes nest both ways, ADR-0017 §4). Pipeline carries the count of
 * clients in the first stage (1.9b, ADR-0017 "Revision 1.9" §4), live through the shared cache.
 */

export const RAIL_ID = "workspace-rail";

const MIRRORED = "rtl:-scale-x-100";

export function ShortcutHint({
  action,
  className,
}: {
  action: ShortcutAction;
  className?: string;
}) {
  const { platform } = useWorkspace();
  return (
    <KbdGroup className={className}>
      {shortcutKeys(action, platform).map((k) => (
        <Kbd key={k} className="border-white/20 bg-transparent text-sidebar-muted shadow-none">
          {k}
        </Kbd>
      ))}
    </KbdGroup>
  );
}

/** The brand mark on a glossy primary tile (decorative: the name is next to it). */
export function BrandTile({ brand, size = 38 }: { brand: OrvixBrand; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="btn-gloss btn-primary grid shrink-0 place-items-center rounded-[12px]"
      style={{ inlineSize: size, blockSize: size }}
    >
      <Logo
        brand={brand.logo}
        variant="mark"
        size={Math.round(size * 0.58)}
        className="text-primary-foreground"
      />
    </span>
  );
}

export function WorkspaceRail({ className }: { className?: string }) {
  const {
    brand,
    agency,
    session,
    desktop,
    panels,
    setPanel,
    openCommand,
    railCollapsed,
    setRailCollapsed,
  } = useWorkspace();
  const toggle = (id: "ai" | "appearance") =>
    desktop
      ? { "aria-expanded": panels[id], "aria-controls": PANEL_IDS[id] }
      : { "aria-haspopup": "dialog" as const };
  return (
    <Rail id={RAIL_ID} label="Workspace" collapsed={railCollapsed} className={className}>
      <div className="flex h-12 shrink-0 items-center">
        <span className="grid w-[50px] shrink-0 place-items-center">
          <BrandTile brand={brand} />
        </span>
        <span className="grid min-w-0 transition-opacity duration-(--d2) group-data-collapsed/rail:opacity-0">
          <span className="truncate font-[680] text-[0.9rem]">{brand.name}</span>
          <span className="truncate text-caption text-sidebar-muted">Demo workspace</span>
        </span>
      </div>
      <RailItem
        icon={<AssistantOrb className="size-[30px]" />}
        label="Ask the assistant"
        trailing={<ShortcutHint action="assistant" />}
        onClick={() => setPanel("ai", !panels.ai)}
        {...toggle("ai")}
        className="mt-2 min-h-[46px] rounded-[16px] border-white/16 bg-linear-to-b from-white/16 to-white/5 font-[600] shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_10px_22px_-14px_rgb(0_0_0/0.6)]"
      />
      <RailItem
        icon={<Search className="size-[18px]" />}
        label="Search"
        trailing={<ShortcutHint action="command" />}
        onClick={openCommand}
        aria-haspopup="dialog"
        className="min-h-[38px] rounded-[12px] border-white/10 bg-[rgb(0_0_0/0.12)] text-sidebar-muted hover:text-sidebar-foreground"
      />
      <nav aria-label="Workspace pages" className="grid grid-cols-1 gap-1">
        {(["main", "library"] as const).map((section) => (
          <RailSection key={section} label={SECTION_LABELS[section]}>
            {NAV.filter((n) => n.section === section).map((n) => {
              const Icon = n.icon;
              return (
                <li key={n.id}>
                  {n.id === "pipeline" ? (
                    <PipelineRailItem brand={brand} icon={<Icon className="size-[18px]" />} />
                  ) : (
                    <RailItem
                      icon={<Icon className="size-[18px]" />}
                      label={n.label(brand)}
                      render={<Link to={n.to} />}
                    />
                  )}
                </li>
              );
            })}
          </RailSection>
        ))}
      </nav>
      <div className="mt-auto grid grid-cols-1 gap-0.5 pt-3">
        <RailItem
          icon={<Palette className="size-[18px]" />}
          label="Appearance"
          onClick={() => setPanel("appearance", !panels.appearance)}
          {...toggle("appearance")}
        />
        <RailItem
          icon={
            railCollapsed ? (
              <PanelLeftOpen className={cn("size-[18px]", MIRRORED)} />
            ) : (
              <PanelLeftClose className={cn("size-[18px]", MIRRORED)} />
            )
          }
          label={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!railCollapsed}
          aria-controls={RAIL_ID}
          onClick={() => setRailCollapsed(!railCollapsed)}
        />
        <div className="mt-1 flex h-[52px] items-center border-white/10 border-t pt-2">
          <span className="grid w-[50px] shrink-0 place-items-center">
            <Avatar name="Guest" size="sm" />
          </span>
          <span className="grid min-w-0 transition-opacity duration-(--d2) group-data-collapsed/rail:opacity-0">
            <span className="truncate font-[620] text-small">Guest workspace</span>
            <span className="truncate text-caption text-sidebar-muted">
              {sandboxStatus(session.tenant.expiresAt, session.tenant.isSandbox)}
            </span>
          </span>
        </div>
        <RailItem
          icon={<AgencyChip agency={agency} />}
          label={`Built by ${agency.name}`}
          render={<Link to="/" />}
          className="text-small text-sidebar-muted hover:text-sidebar-foreground"
        />
      </div>
    </Rail>
  );
}

/**
 * Pipeline with its count (D4): the first page of the first stage's list, the same query (and
 * cache entry) as the board's unfiltered first column, so a move, an arrival or a realtime
 * refetch updates both at once. No count until it loads (or if it fails).
 */
function PipelineRailItem({ brand, icon }: { brand: OrvixBrand; icon: ReactNode }) {
  const env = usePipelineEnv();
  const { data } = useInfiniteQuery(leadListQuery(env, { stage: "new" }));
  const badge = pipelineBadge(brand, data?.pages[0]);
  return (
    <RailItem
      icon={icon}
      label={navEntry("pipeline").label(brand)}
      count={badge?.count}
      countLabel={badge?.label}
      render={<Link to="/app/pipeline" />}
    />
  );
}

/** The agency mark in a nested `agency` scope: agency colours on an agency surface. */
export function AgencyChip({ agency }: { agency: OrvixBrand }) {
  return (
    <BrandScope
      preset="agency"
      className="grid size-7 place-items-center rounded-[9px] border border-border bg-surface"
    >
      <Logo brand={agency.logo} variant="mark" size={20} />
    </BrandScope>
  );
}
