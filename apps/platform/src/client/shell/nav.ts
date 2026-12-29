import BookOpen from "lucide-react/icons/book-open";
import CalendarDays from "lucide-react/icons/calendar-days";
import ChartLine from "lucide-react/icons/chart-line";
import Columns3 from "lucide-react/icons/columns-3";
import House from "lucide-react/icons/house";
import type { ComponentType, SVGProps } from "react";
import type { OrvixBrand } from "./brand-types";
import { term } from "./brands";

/**
 * The workspace's pages (ADR-0017): one registry drives the rail, the mobile dock, the command
 * menu, page titles and breadcrumbs. A node test checks every entry against the generated route
 * tree and every workspace route against this list.
 */

export type NavId = "pipeline" | "calendar" | "catalog" | "knowledge" | "insights";

export interface NavEntry {
  id: NavId;
  to: `/app/${NavId}`;
  section: "main" | "library";
  /** In the mobile dock (four destinations; the rest live under More). */
  dock: boolean;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: (brand: OrvixBrand) => string;
  /** One line under the page title. */
  description: (brand: OrvixBrand) => string;
  /** Extra words the command menu matches. */
  keywords: (brand: OrvixBrand) => string[];
}

const lower = (text: string) => text.toLocaleLowerCase();

export const NAV: readonly NavEntry[] = [
  {
    id: "pipeline",
    to: "/app/pipeline",
    section: "main",
    dock: true,
    icon: Columns3,
    label: () => "Pipeline",
    description: (b) =>
      `Every ${lower(term(b, "lead", 1))} from first inquiry to a signed deal, by stage.`,
    keywords: (b) => [term(b, "lead"), "leads", "board", "stages"],
  },
  {
    id: "calendar",
    to: "/app/calendar",
    section: "main",
    dock: true,
    icon: CalendarDays,
    label: () => "Calendar",
    description: (b) =>
      `${term(b, "booking")} for each ${lower(term(b, "resource", 1))}, and the hours open for booking.`,
    keywords: (b) => [term(b, "booking"), term(b, "resource"), "schedule", "availability"],
  },
  {
    id: "catalog",
    to: "/app/catalog",
    section: "library",
    dock: true,
    icon: House,
    label: (b) => term(b, "catalogItem"),
    description: (b) =>
      `Your ${lower(term(b, "catalogItem"))}, with the details the assistant can quote.`,
    keywords: () => ["catalog", "listings", "inventory"],
  },
  {
    id: "knowledge",
    to: "/app/knowledge",
    section: "library",
    dock: true,
    icon: BookOpen,
    label: () => "Knowledge",
    description: () => "The documents the assistant answers from, with their sources.",
    keywords: () => ["documents", "policies", "faq", "sources"],
  },
  {
    id: "insights",
    to: "/app/insights",
    section: "library",
    dock: false,
    icon: ChartLine,
    label: () => "Insights",
    description: (b) => `Conversations, ${lower(term(b, "booking"))}, speed and test results.`,
    keywords: () => ["analytics", "evals", "latency", "reports"],
  },
];

export const SECTION_LABELS = { main: "Main", library: "Library" } as const;

export function navEntry(id: NavId): NavEntry {
  const entry = NAV.find((n) => n.id === id);
  if (!entry) throw new Error(`No nav entry "${id}"`);
  return entry;
}
