import { useEffect, useMemo, useState } from "react";
import { KnowledgeEnvProvider } from "../../knowledge/api";
import { refetchDocuments } from "../../knowledge/queries";
import { KnowledgeScreen } from "../../knowledge/screen";
import type { KnowledgeSearch } from "../../knowledge/search";
import type { MockStore } from "../../mocks/store";
import { delayedDeletes } from "../../shell/delayed-delete";
import { confirmHold, failThenChange, focusMovedOn } from "../actions";
import { during } from "../ready";
import {
  previewBrand,
  StateHeader,
  type StateProps,
  useStateQueries,
  WorkspaceState,
} from "../state-page";
import {
  type KnowledgeState,
  PREVIEW_NOW,
  previewKnowledgeApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * A knowledge state: the real page over the mock store at a fixed instant. The editor, uploads and
 * deletes work locally, so the review can click through.
 */

async function run(action: StateAction, store: MockStore, refresh: () => Promise<unknown>) {
  if (action.kind === "fail-then-change") {
    await failThenChange(() => {
      action.change(store);
      return refresh();
    });
    return;
  }
  await confirmHold();
  if (action.flush) {
    await focusMovedOn();
    await delayedDeletes.flush(action.id);
  }
}

export function KnowledgePreview({
  state,
  site,
  ...page
}: StateProps & { state: Pick<KnowledgeState, "build">; site?: "business" }) {
  const [brand] = useState(() => previewBrand(site));
  const view = useMemo(() => state.build(), [state]);
  const store = useMemo(() => previewStore(view), [view]);
  const env = useMemo(
    () => ({ api: previewKnowledgeApi(store, view), now: () => PREVIEW_NOW }),
    [store, view],
  );
  const client = useStateQueries();
  const [search, setSearch] = useState<KnowledgeSearch>(view.search);
  useEffect(() => {
    if (view.after) void during(run(view.after, store, () => refetchDocuments(client)));
  }, [view, store, client]);
  return (
    <KnowledgeEnvProvider value={env}>
      <WorkspaceState {...page} client={client}>
        <KnowledgeScreen
          brand={brand}
          search={search}
          onOpenDoc={(doc) => setSearch({ doc })}
          onCloseDoc={() => setSearch({})}
          onFollowDoc={(doc) => setSearch({ doc })}
          editorPreview={view.editor}
          uploadPreview={view.upload}
          header={(actions) => <StateHeader id="knowledge" brand={brand} actions={actions} />}
        />
      </WorkspaceState>
    </KnowledgeEnvProvider>
  );
}
