import type { InsightsWindow } from "@orvix-ai-crm/contracts";
import { StatusBadge } from "@orvix-ai-crm/ui";
import { useMemo, useState } from "react";
import { InsightsApiProvider } from "../../insights/api";
import { InsightsScreen } from "../../insights/screen";
import {
  previewBrand,
  StateHeader,
  type StateProps,
  useStateQueries,
  WorkspaceState,
} from "../state-page";
import { type InsightsState, previewInsightsApi } from "./states";

/** An Insights state: the real page over the generated sample at a fixed instant. */
export function InsightsPreview({ state, ...page }: StateProps & { state: InsightsState }) {
  const [brand] = useState(() => previewBrand());
  const api = useMemo(() => previewInsightsApi(state.view), [state]);
  const [window, setWindow] = useState<InsightsWindow>(state.view.window);
  return (
    <WorkspaceState {...page} client={useStateQueries()}>
      <InsightsApiProvider value={api}>
        <InsightsScreen
          brand={brand}
          window={window}
          onWindow={setWindow}
          onTalk={() => undefined}
          header={(actions) => (
            <StateHeader
              id="insights"
              brand={brand}
              meta={<StatusBadge tone="neutral">Sample numbers</StatusBadge>}
              actions={actions}
            />
          )}
        />
      </InsightsApiProvider>
    </WorkspaceState>
  );
}
