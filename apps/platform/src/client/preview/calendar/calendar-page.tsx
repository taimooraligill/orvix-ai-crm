import calendarSpecs from "virtual:orvix-calendar";
import { useEffect, useMemo, useState } from "react";
import { CalendarEnvProvider } from "../../calendar/api";
import { CalendarScreen } from "../../calendar/screen";
import type { CalendarSearch } from "../../calendar/search";
import type { MockStore } from "../../mocks/store";
import { delayedDeletes } from "../../shell/delayed-delete";
import { confirmHold, failThenChange, focusMovedOn, sheetUp, typeInto, waitFor } from "../actions";
import { during } from "../ready";
import {
  previewBrand,
  StateHeader,
  type StateProps,
  useStateQueries,
  VERTICAL,
  WorkspaceState,
} from "../state-page";
import {
  type CalendarState,
  OFFICE_ZONE,
  previewCalendarApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * A calendar state: the real page over the mock store at a fixed instant. The week bar, the agent
 * list, the sheets, cancels, moves, saves and deletes work locally, so the review can click through.
 */

async function run(
  action: StateAction,
  { search, store, refresh }: { search: CalendarSearch; store: MockStore; refresh: () => unknown },
) {
  if (action.kind === "fail-then-change") {
    await failThenChange(async () => {
      action.change(store);
      await refresh();
    });
    return;
  }
  if (action.kind === "move") {
    (await waitFor('[data-slot="move-showing"]')).click();
    return;
  }
  if (action.kind === "type") {
    const field = await waitFor(`[id="${action.into}"]`);
    field.scrollIntoView({ block: "center" });
    field.focus();
    typeInto(field, action.text);
    return;
  }
  if (action.kind === "copy") {
    // Once the sheet is up, as a person would: a list opened with it would be hidden from the
    // accessibility tree along with the rest of the page.
    const day = await waitFor(
      `[data-slot="hours-editor"][data-open] [data-hours-day="${action.day}"]`,
    );
    const open = [...day.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Copy to other days"),
    );
    open?.scrollIntoView({ block: "center" });
    open?.click();
    const boxes = (await waitFor('[data-slot="copy-days"]')).querySelectorAll<HTMLElement>(
      '[role="checkbox"]',
    );
    for (const at of action.tick) boxes[at]?.click();
    return;
  }
  if (action.kind === "more") {
    // The lanes follow the columns' measured width, so the button comes a moment after the week.
    (await waitFor("[data-more]")).click();
    return;
  }
  if (action.kind === "elsewhere") {
    // Once the page has shown the data before it (and the sheet it's about, if one is open).
    await waitFor(
      '[data-slot="calendar-week"] [data-day-body], [data-slot="calendar-agenda"] [data-day]',
    );
    if (search.exception) await waitFor('[data-slot="exception-sheet"] dl');
    action.change(store);
    await refresh();
    return;
  }
  const sheet = action.kind === "delete" ? "exception-sheet" : "booking-sheet";
  await confirmHold(`[data-slot="${sheet}"]`);
  const row = action.kind === "delete" ? search.exception : search.booking;
  if (action.flush && row) {
    await focusMovedOn();
    await delayedDeletes.flush(row);
  }
}

/** The sheet, and what an editor opened with older hours has to say about it. */
async function opened(changed: boolean) {
  await sheetUp();
  if (changed) await waitFor('[data-slot="message-line"] [role="status"] button');
}

const withoutSheet = ({
  booking: _booking,
  hours: _hours,
  exception: _exception,
  ...rest
}: CalendarSearch): CalendarSearch => rest;

export function CalendarPreview({ state, ...page }: StateProps & { state: CalendarState }) {
  const [brand] = useState(() => previewBrand());
  const spec = calendarSpecs[VERTICAL];
  const view = useMemo(() => state.build(), [state]);
  const store = useMemo(() => previewStore(view), [view]);
  const env = useMemo(
    () => ({
      api: previewCalendarApi(store, view),
      now: () => view.now,
      viewerZone: () => view.viewerZone ?? OFFICE_ZONE,
    }),
    [store, view],
  );
  const client = useStateQueries();
  const [search, setSearch] = useState<CalendarSearch>(view.search);
  const highlight = useMemo(() => new Set(view.highlight ?? []), [view]);
  useEffect(() => {
    const { booking, hours, exception } = view.search;
    if (booking || hours || exception) {
      void during(opened(view.hours?.openedWith !== undefined));
    }
    if (!view.after) return;
    const refresh = () => client.invalidateQueries({ queryKey: ["calendar"] });
    void during(run(view.after, { search: view.search, store, refresh }));
  }, [view, store, client]);
  if (!spec) throw new Error(`Preview: no calendar for ${VERTICAL}.`);
  return (
    <CalendarEnvProvider value={env}>
      <WorkspaceState {...page} client={client} maxWidth={view.width}>
        <CalendarScreen
          brand={brand}
          spec={spec}
          search={search}
          onPatch={(patch) => setSearch((prev) => ({ ...prev, ...patch }))}
          onOpenSheet={(sheet, options) =>
            setSearch((prev) => ({
              ...withoutSheet(prev),
              ...sheet,
              ...(options?.week ? { week: options.week } : {}),
            }))
          }
          onCloseSheet={() => setSearch(withoutSheet)}
          onOpenClient={() => undefined}
          onOpenProperty={() => undefined}
          sheetPreview={view.sheet}
          hoursPreview={view.hours}
          exceptionPreview={view.exception}
          newKind={view.newKind}
          openDay={view.openDay}
          openAgents={view.openAgents}
          staticHighlight={highlight}
          header={(actions) => <StateHeader id="calendar" brand={brand} actions={actions} />}
        />
      </WorkspaceState>
    </CalendarEnvProvider>
  );
}
