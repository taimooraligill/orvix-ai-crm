import { createMemoryHistory } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { App, createAppRouter } from "../../router";
import { RootErrorBoundary } from "../../shell/root-error";
import { withLook } from "../gallery";
import { PreviewBar } from "../preview-bar";
import { during, watchQueries } from "../ready";
import { type StateProps, useDrawn } from "../state-page";
import type { AppState } from "./states";

/** The live app in one situation: the landing page, the workspace's frame, an error page. */
export function AppPreview({ state, entry, look }: StateProps & { state: AppState }) {
  useDrawn(entry);
  const [router] = useState(() => {
    if (state.path === null) return null;
    const start = withLook(state.path, { dir: look.dir ?? null });
    const made = createAppRouter(createMemoryHistory({ initialEntries: [start] }));
    state.prepare?.(made);
    watchQueries(made.options.context.queryClient);
    return made;
  });
  useEffect(() => {
    if (state.after) void during(state.after());
  }, [state]);
  return (
    <div data-orvix-preview="">
      {look.bar ? <PreviewBar entry={entry} look={look} /> : null}
      {router ? (
        <App router={router} />
      ) : (
        <RootErrorBoundary>
          <Crash />
        </RootErrorBoundary>
      )}
    </div>
  );
}

function Crash(): ReactNode {
  throw new Error("Preview: the app crashes on purpose");
}
