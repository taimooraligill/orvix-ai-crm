import type { LeadCard } from "@orvix-ai-crm/contracts";
import { LEAD_STAGES } from "@orvix-ai-crm/contracts/values";
import { BoardCard, MenuItem, MoveMenu, StatusBadge } from "@orvix-ai-crm/ui";
import CalendarClock from "lucide-react/icons/calendar-clock";
import SignalHigh from "lucide-react/icons/signal-high";
import SignalLow from "lucide-react/icons/signal-low";
import SignalMedium from "lucide-react/icons/signal-medium";
import type { OrvixBrand } from "../shell/brand-types";
import {
  absoluteTime,
  budgetLabel,
  leadName,
  nextBookingLabel,
  relativeTime,
  scoreLabel,
  stageLabel,
  URGENCY_LABELS,
} from "./format";
import type { LeadStage } from "./search";

/**
 * A client's card (design-system §11 "Pipeline"): name and Move menu; intent; budget, urgency
 * (text with an icon, never colour alone) and score; the next showing; the last update. The whole
 * card opens the drawer; the Move menu is its keyboard and single-tap move (ADR-0019 D3).
 */

const URGENCY_ICONS = { high: SignalHigh, med: SignalMedium, low: SignalLow } as const;

export interface LeadCardProps {
  brand: OrvixBrand;
  card: LeadCard;
  now: number;
  onOpen: (id: string) => void;
  onMove: (card: LeadCard, to: LeadStage) => void;
  /** Warms the drawer on intent (pointer over, focus inside). */
  onIntent?: (id: string) => void;
  /** The phone list shows the stage (the board's columns already do). */
  showStage?: boolean;
}

export function stageOptions(brand: OrvixBrand) {
  return LEAD_STAGES.map((stage) => ({ value: stage, label: stageLabel(brand, stage) }));
}

export function LeadCardView({
  brand,
  card,
  now,
  onOpen,
  onMove,
  onIntent,
  showStage,
}: LeadCardProps) {
  const name = leadName(brand, card);
  const stage = stageLabel(brand, card.stage);
  const budget = budgetLabel(brand, card);
  const score = scoreLabel(card.score);
  const Urgency = card.urgency ? URGENCY_ICONS[card.urgency] : null;
  return (
    <BoardCard
      title={name}
      onOpen={() => onOpen(card.id)}
      openProps={{ "data-open-for": card.id }}
      onPointerEnter={onIntent ? () => onIntent(card.id) : undefined}
      onFocus={onIntent ? () => onIntent(card.id) : undefined}
      action={
        <MoveMenu
          label={`Move ${name}, now in ${stage}`}
          groupLabel="Move to"
          value={card.stage}
          options={stageOptions(brand)}
          onMove={(to) => onMove(card, to as LeadStage)}
          triggerProps={{ "data-move-for": card.id }}
        >
          <MenuItem onClick={() => onOpen(card.id)}>Open details</MenuItem>
        </MoveMenu>
      }
    >
      {showStage ? (
        <p className="m-0">
          <StatusBadge tone="neutral">{stage}</StatusBadge>
        </p>
      ) : null}
      {card.intent ? (
        <p className="m-0 line-clamp-2 text-muted-foreground text-small">{card.intent}</p>
      ) : null}
      {budget || Urgency || score ? (
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground text-small">
          {budget ? <span className="font-[560] tabular-nums">{budget}</span> : null}
          {Urgency && card.urgency ? (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Urgency aria-hidden="true" className="size-3.5" />
              {URGENCY_LABELS[card.urgency]}
            </span>
          ) : null}
          {score ? <span className="text-muted-foreground tabular-nums">{score}</span> : null}
        </p>
      ) : null}
      {card.nextBooking ? (
        <p className="m-0 inline-flex items-start gap-1.5 text-foreground text-small">
          <CalendarClock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-link" />
          <span>{nextBookingLabel(brand, card)}</span>
        </p>
      ) : null}
      <p className="m-0 text-caption text-muted-foreground">
        Updated{" "}
        <time dateTime={card.updatedAt} title={absoluteTime(brand.locale, card.updatedAt)}>
          {relativeTime(brand.locale, card.updatedAt, now)}
        </time>
      </p>
    </BoardCard>
  );
}
