import { useBlocker } from "@tanstack/react-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useWorkspace } from "./workspace";

/**
 * The unsaved-changes guard of the workspace editors (ADR-0020 D9; probe P2 of step 1.10a). While
 * `dirty`, every way out asks first:
 *
 * - **Router navigations** (the editor's own close, Esc and backdrop, which navigate; browser Back
 *   and Forward; the rail and dock; command-menu picks; a toast's "View") go through TanStack
 *   Router's `useBlocker` whenever they leave this page or change the editor's own search param.
 *   Other param changes (filters, `panel`) pass.
 * - **Panels:** the workspace opens a panel in its own state before it touches the URL, so the
 *   editor registers a leave guard that `setPanel` asks first (the one-panel rule would close it).
 * - **Reload and tab close:** `beforeunload`, only while dirty (MDN).
 *
 * The prompt's Discard releases the guard before it lets the exit through, so the follow-up
 * navigation that closes the editor isn't blocked a second time.
 */

export interface UnsavedPrompt {
  keep: () => void;
  discard: () => void;
}

export interface UnsavedGuard {
  /** The prompt to show, while an exit waits for an answer. */
  prompt: UnsavedPrompt | null;
  /**
   * Stop guarding until the form next has changes: after a save, the editor's own follow-up
   * navigation (to a new ID) runs in the same tick, before the clean form has re-rendered.
   */
  release: () => void;
}

export function useUnsavedGuard({
  dirty,
  param,
}: {
  dirty: boolean;
  /** The search param that holds this editor's record (`item`, `doc`). */
  param: string;
}): UnsavedGuard {
  const { registerLeaveGuard } = useWorkspace();
  const released = useRef(false);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // A new change after a discard (or a save) guards again.
  useEffect(() => {
    if (!dirty) released.current = false;
  }, [dirty]);
  const guarding = () => dirtyRef.current && !released.current;

  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (!guarding()) return false;
      const from = current.search as Record<string, unknown>;
      const to = next.search as Record<string, unknown>;
      return current.pathname !== next.pathname || from[param] !== to[param];
    },
    enableBeforeUnload: guarding,
    withResolver: true,
  });

  const [panelExit, setPanelExit] = useState<(() => void) | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `guarding` reads refs only.
  useEffect(
    () =>
      registerLeaveGuard((proceed) => {
        if (!guarding()) return false;
        setPanelExit(() => proceed);
        return true;
      }),
    [registerLeaveGuard],
  );

  const release = useCallback(() => {
    released.current = true;
  }, []);

  if (blocker.status === "blocked") {
    return {
      prompt: {
        keep: blocker.reset,
        discard: () => {
          release();
          blocker.proceed();
        },
      },
      release,
    };
  }
  if (panelExit) {
    return {
      prompt: {
        keep: () => setPanelExit(null),
        discard: () => {
          release();
          setPanelExit(null);
          panelExit();
        },
      },
      release,
    };
  }
  return { prompt: null, release };
}

export type UnsavedGuardHook = typeof useUnsavedGuard;

/** State pages render outside the router and the workspace: they provide a guard that never asks. */
const GuardContext = createContext<UnsavedGuardHook | null>(null);
export const UnsavedGuardProvider = GuardContext.Provider;
export const useNoGuard: UnsavedGuardHook = () => ({ prompt: null, release: () => undefined });

/** The editors' guard: the real one in the workspace, the provided one elsewhere. */
export function useEditorGuard(options: Parameters<UnsavedGuardHook>[0]): UnsavedGuard {
  const useGuard = useContext(GuardContext) ?? useUnsavedGuard;
  return useGuard(options);
}
