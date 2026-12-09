import {
  type Announcements,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../components/tabs";
import { cn } from "../lib/cn";
import { prefersReducedMotion, springEasing } from "../lib/motion";

/**
 * The pipeline board (ADR-0019 U1, D3, D5; design-system §11 "Pipeline"): columns of cards that
 * move between columns. Generic and router-agnostic: the host renders each card and decides what a
 * move means (`onMove`). dnd-kit stays inside this file (U4: it ships with the pipeline only).
 *
 * - **Moving is menu-first (D3).** Every card carries its own "Move to…" menu (`MoveMenu`); that's
 *   the keyboard, screen-reader and single-tap path. Dragging is an enhancement for a mouse (after
 *   6 px) and touch (after a 250 ms press, so swipes still scroll). No keyboard sensor: one
 *   keyboard model. dnd-kit's own draggable attributes aren't spread, because each card's buttons
 *   are its focus targets; pointer drags are still announced in the host's words.
 * - **Columns layout:** a focusable, horizontally scrolling region. When columns are hidden, the
 *   side they hide on fades (the 1.6 gate's scroll cue), mirrored in right-to-left.
 * - **Tabs layout (phones, D5):** Spotlight tabs with each column's label and count over one
 *   column; a horizontal swipe moves to the neighbouring column. No dragging.
 */

export interface BoardColumnView<T> {
  id: string;
  label: string;
  /** The visible count, e.g. "8" or "50+". */
  count: string;
  /** The count in words for screen readers, e.g. "8 clients". */
  countLabel: string;
  items: readonly T[];
  /** Shown when the column has no items. */
  empty?: ReactNode;
  /** After the items (e.g. "Load more"). */
  footer?: ReactNode;
  /** Replaces the items while they load (skeleton cards of the final size). */
  placeholder?: ReactNode;
}

/** Words for pointer drags, in the host's vocabulary. */
export interface BoardText {
  /** On the column under a dragged card, e.g. "Move to Qualified". */
  dropHint: (columnLabel: string) => string;
  pickedUp: (itemLabel: string, columnLabel: string) => string;
  over: (itemLabel: string, columnLabel: string) => string;
  /** A drag that ended without a move. */
  cancelled: (itemLabel: string, columnLabel: string) => string;
}

export interface BoardProps<T> {
  /** The region's name, e.g. "Pipeline board". */
  label: string;
  columns: readonly BoardColumnView<T>[];
  getId: (item: T) => string;
  /** The item's name in announcements. */
  getLabel: (item: T) => string;
  renderCard: (item: T, state: { overlay: boolean }) => ReactNode;
  /** A drop on another column. Menus call the host directly. */
  onMove: (itemId: string, toColumnId: string) => void;
  text: BoardText;
  /** `tabs` on phones (D5). */
  layout?: "columns" | "tabs";
  /** Pointer dragging in the columns layout (default on). */
  draggable?: boolean;
  /** Items that just changed: a tint that fades over 1.6 s. */
  highlighted?: ReadonlySet<string>;
  /** Tabs layout: the shown column (controlled), and its change handler. */
  activeColumn?: string;
  onActiveColumnChange?: (columnId: string) => void;
  /** Preview pages only: a static mid-drag look (an item lifted over a column). */
  staticDrag?: { itemId: string; overColumnId: string };
  className?: string;
}

export function Board<T>(props: BoardProps<T>) {
  return props.layout === "tabs" ? <TabsBoard {...props} /> : <ColumnsBoard {...props} />;
}

// ── Columns layout ──────────────────────────────────────────────────────────────────────────────

/** Pointer inside a column wins; between columns, the column the dragged card overlaps most. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

function ColumnsBoard<T>({
  label,
  columns,
  getId,
  getLabel,
  renderCard,
  onMove,
  text,
  draggable = true,
  highlighted,
  staticDrag,
  className,
}: BoardProps<T>) {
  const scroller = useRef<HTMLDivElement>(null);
  const overflow = useOverflowEdges(scroller);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  const index = useMemo(() => {
    const map = new Map<string, { item: T; column: BoardColumnView<T> }>();
    for (const column of columns)
      for (const item of column.items) map.set(getId(item), { item, column });
    return map;
  }, [columns, getId]);
  const columnLabel = useCallback(
    (id: unknown) => columns.find((c) => c.id === id)?.label ?? "",
    [columns],
  );

  const [active, setActive] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  const activeEntry = active === null ? undefined : index.get(active);
  const willMove =
    activeEntry !== undefined && overColumn !== null && overColumn !== activeEntry.column.id;

  useEffect(() => {
    if (settling === null) return;
    const timer = window.setTimeout(() => setSettling(null), 700);
    return () => window.clearTimeout(timer);
  }, [settling]);

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => {
      const entry = index.get(String(a.id));
      return entry ? text.pickedUp(getLabel(entry.item), entry.column.label) : undefined;
    },
    onDragOver: ({ active: a, over }) => {
      const entry = index.get(String(a.id));
      return entry && over ? text.over(getLabel(entry.item), columnLabel(over.id)) : undefined;
    },
    // A move is announced by the host's confirmation (its toast), so the drop itself stays quiet.
    onDragEnd: ({ active: a, over }) => {
      const entry = index.get(String(a.id));
      if (!entry || (over && over.id !== entry.column.id)) return undefined;
      return text.cancelled(getLabel(entry.item), entry.column.label);
    },
    onDragCancel: ({ active: a }) => {
      const entry = index.get(String(a.id));
      return entry ? text.cancelled(getLabel(entry.item), entry.column.label) : undefined;
    },
  };

  const onDragStart = (event: DragStartEvent) => {
    setActive(String(event.active.id));
    setOverColumn(null);
  };
  const onDragOver = (event: DragOverEvent) =>
    setOverColumn(event.over ? String(event.over.id) : null);
  const onDragEnd = (event: DragEndEvent) => {
    const id = String(event.active.id);
    const entry = index.get(id);
    const to = event.over ? String(event.over.id) : null;
    setActive(null);
    setOverColumn(null);
    if (entry && to && to !== entry.column.id) {
      setSettling(id);
      onMove(id, to);
    }
  };
  const onDragCancel = () => {
    setActive(null);
    setOverColumn(null);
  };

  const reduced = prefersReducedMotion();
  // A drop that moves the card skips the fly-back; the card settles in its new column instead.
  const dropAnimation =
    reduced || willMove
      ? null
      : { duration: 320, easing: springEasing("spring-soft", scroller.current ?? undefined) };

  return (
    <div
      data-slot="board"
      className={cn(
        "relative min-w-0 rounded-surface outline-ring has-[[data-slot=board-scroller]:focus-visible]:outline-2 has-[[data-slot=board-scroller]:focus-visible]:outline-offset-2 has-[[data-slot=board-scroller]:focus-visible]:outline-solid",
        className,
      )}
    >
      <DndContext
        sensors={draggable ? sensors : undefined}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{ announcements, screenReaderInstructions: { draggable: "" } }}
        autoScroll={{ acceleration: 12, threshold: { x: 0.12, y: 0.15 } }}
      >
        <section
          ref={scroller}
          aria-label={label}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a horizontally scrolling region must take keyboard focus to be scrolled (WCAG 2.1.1).
          tabIndex={0}
          data-slot="board-scroller"
          data-overflow-start={overflow.start ? "" : undefined}
          data-overflow-end={overflow.end ? "" : undefined}
          className="board-scroller flex items-start gap-3 overflow-x-auto pt-0.5 pb-3 outline-none"
        >
          {columns.map((column) => (
            <Column
              key={column.id}
              column={column}
              getId={getId}
              renderCard={renderCard}
              draggable={draggable}
              highlighted={highlighted}
              settling={settling}
              dropHint={text.dropHint(column.label)}
              over={
                activeEntry !== undefined && activeEntry.column.id !== column.id
                  ? overColumn === column.id
                  : false
              }
              staticDrag={staticDrag}
              staticItem={
                staticDrag?.overColumnId === column.id
                  ? index.get(staticDrag.itemId)?.item
                  : undefined
              }
            />
          ))}
        </section>
        <DragOverlay dropAnimation={dropAnimation} zIndex={70}>
          {activeEntry ? (
            <div data-slot="board-overlay" className="board-overlay" inert aria-hidden="true">
              {renderCard(activeEntry.item, { overlay: true })}
              {willMove && overColumn !== null ? (
                // Next to the pointer wherever the column is scrolled (the target isn't shown by
                // its tint alone); screen readers hear dnd-kit's announcement instead.
                <p data-slot="board-drop-hint" className="board-drop-hint">
                  {text.dropHint(columnLabel(overColumn))}
                </p>
              ) : null}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function Column<T>({
  column,
  getId,
  renderCard,
  draggable,
  highlighted,
  settling,
  dropHint,
  over: dragOver,
  staticDrag,
  staticItem,
}: {
  column: BoardColumnView<T>;
  getId: (item: T) => string;
  renderCard: BoardProps<T>["renderCard"];
  draggable: boolean;
  highlighted: ReadonlySet<string> | undefined;
  settling: string | null;
  dropHint: string;
  over: boolean;
  staticDrag: BoardProps<T>["staticDrag"];
  staticItem: T | undefined;
}) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const headingId = useId();
  const over = dragOver || staticDrag?.overColumnId === column.id;
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      data-slot="board-column"
      data-column={column.id}
      data-over={over ? "" : undefined}
      className="board-column relative grid w-72 shrink-0 content-start gap-2.5 rounded-surface border border-border bg-surface-2 p-2.5"
    >
      <ColumnHeading id={headingId} column={column} />
      {column.placeholder ?? (
        <>
          {column.items.length > 0 ? (
            <ul className="m-0 grid list-none gap-2 p-0">
              {column.items.map((item) => {
                const id = getId(item);
                return (
                  <BoardItem
                    key={id}
                    id={id}
                    draggable={draggable}
                    highlighted={highlighted?.has(id) ?? false}
                    settling={settling === id}
                    staticLifted={staticDrag?.itemId === id}
                  >
                    {renderCard(item, { overlay: false })}
                  </BoardItem>
                );
              })}
            </ul>
          ) : (
            column.empty
          )}
          {column.footer}
        </>
      )}
      {staticItem !== undefined ? (
        <div
          data-slot="board-overlay"
          className="board-overlay board-overlay-static"
          inert
          aria-hidden="true"
        >
          {renderCard(staticItem, { overlay: true })}
          <p data-slot="board-drop-hint" className="board-drop-hint">
            {dropHint}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function ColumnHeading<T>({ id, column }: { id: string; column: BoardColumnView<T> }) {
  return (
    <h2
      id={id}
      className="flex min-h-7 items-center justify-between gap-2 px-1 font-[620] text-foreground text-small"
    >
      <span className="min-w-0 truncate">{column.label}</span>
      <span
        aria-hidden="true"
        data-slot="board-count"
        className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-capsule border border-border bg-surface px-2 font-[600] text-caption text-muted-foreground tabular-nums"
      >
        {column.count}
      </span>
      <span className="sr-only">, {column.countLabel}</span>
    </h2>
  );
}

function BoardItem({
  id,
  draggable,
  highlighted,
  settling,
  staticLifted,
  children,
}: {
  id: string;
  draggable: boolean;
  highlighted: boolean;
  settling: boolean;
  staticLifted: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, disabled: !draggable });
  return (
    <li
      ref={setNodeRef}
      {...(draggable ? listeners : {})}
      data-slot="board-item"
      data-item={id}
      data-dragging={isDragging || staticLifted ? "" : undefined}
      data-highlight={highlighted ? "" : undefined}
      data-settle={settling ? "" : undefined}
      className="board-item relative"
    >
      {children}
    </li>
  );
}

/** Which sides of a horizontal scroller hide content (logical: start and end, RTL-aware). */
function useOverflowEdges(ref: React.RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ start: false, end: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      // RTL scrolls with negative `scrollLeft`; its magnitude is the distance from the start.
      const offset = Math.abs(el.scrollLeft);
      const start = offset > 1;
      const end = offset + el.clientWidth < el.scrollWidth - 1;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    el.addEventListener("scroll", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => {
      el.removeEventListener("scroll", schedule);
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [ref]);
  return edges;
}

// ── Tabs layout (phones) ────────────────────────────────────────────────────────────────────────

function TabsBoard<T>({
  label,
  columns,
  getId,
  renderCard,
  highlighted,
  activeColumn,
  onActiveColumnChange,
  className,
}: BoardProps<T>) {
  const [own, setOwn] = useState(columns[0]?.id ?? "");
  const value = activeColumn ?? own;
  const [direction, setDirection] = useState<"next" | "previous" | null>(null);
  const select = (id: string, from: "tab" | "swipe") => {
    const before = columns.findIndex((c) => c.id === value);
    const after = columns.findIndex((c) => c.id === id);
    setDirection(from === "swipe" ? (after > before ? "next" : "previous") : null);
    setOwn(id);
    onActiveColumnChange?.(id);
  };
  const swipe = useSwipe((step) => {
    const at = columns.findIndex((c) => c.id === value);
    const next = columns[at + step];
    if (next) select(next.id, "swipe");
  });
  return (
    <Tabs
      value={value}
      onValueChange={(next) => select(String(next), "tab")}
      data-slot="board"
      data-layout="tabs"
      className={cn("min-w-0 gap-3", className)}
    >
      <TabsList aria-label={label}>
        {columns.map((column) => (
          <TabsTab key={column.id} value={column.id} className="shrink-0 px-3">
            {column.label}
            <span
              aria-hidden="true"
              data-slot="board-count"
              className="inline-flex h-5 min-w-5 items-center justify-center rounded-capsule border border-border bg-surface-2 px-1.5 font-[600] text-caption text-muted-foreground tabular-nums"
            >
              {column.count}
            </span>
            <span className="sr-only">, {column.countLabel}</span>
          </TabsTab>
        ))}
      </TabsList>
      {columns.map((column) => (
        <TabsPanel
          key={column.id}
          value={column.id}
          data-slot="board-panel"
          data-column={column.id}
          data-enter={column.id === value && direction ? direction : undefined}
          className="board-panel grid gap-2.5"
          {...swipe}
        >
          {column.placeholder ??
            (column.items.length > 0 ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {column.items.map((item) => {
                  const id = getId(item);
                  return (
                    <li
                      key={id}
                      data-slot="board-item"
                      data-item={id}
                      data-highlight={highlighted?.has(id) ? "" : undefined}
                      className="board-item relative"
                    >
                      {renderCard(item, { overlay: false })}
                    </li>
                  );
                })}
              </ul>
            ) : (
              column.empty
            ))}
          {column.placeholder ? null : column.footer}
        </TabsPanel>
      ))}
    </Tabs>
  );
}

/**
 * A horizontal swipe (≥ 56 px, clearly more sideways than down) steps to the neighbouring column;
 * the reading direction decides which. Vertical scrolling stays native (`touch-action: pan-y`).
 */
function useSwipe(onStep: (step: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse") return;
      start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      const s = start.current;
      start.current = null;
      if (!s || s.id !== event.pointerId) return;
      const dx = event.clientX - s.x;
      const dy = event.clientY - s.y;
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
      // Finger moving towards the inline start reveals the next column.
      const towardsStart = rtl ? dx > 0 : dx < 0;
      onStep(towardsStart ? 1 : -1);
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}
