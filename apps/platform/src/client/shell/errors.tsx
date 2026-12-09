import { buttonVariants } from "@orvix-ai-crm/ui";
import { type ErrorComponentProps, Link, useRouter } from "@tanstack/react-router";
import CircleAlert from "lucide-react/icons/circle-alert";
import Compass from "lucide-react/icons/compass";
import RotateCcw from "lucide-react/icons/rotate-ccw";
import type { ReactNode } from "react";
import { ApiError } from "../api/client";
import { AgencyLayout } from "./agency";
import { useDocumentTitle } from "./hooks";

/**
 * Not-found and error screens (ADR-0017 §1). Each has one `<h1>` (focused after a navigation), a
 * plain explanation, a short reference code (never the raw error message) and a way forward.
 * Workspace screens render inside the shell; the rest use the agency layout.
 */

export function referenceCode(error: unknown): string {
  return error instanceof ApiError ? error.code : "CLIENT_ERROR";
}

export function MessagePanel({
  icon,
  title,
  children,
  code,
  actions,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  code?: string;
  actions: ReactNode;
}) {
  useDocumentTitle(title);
  return (
    <section className="card mx-auto my-10 grid max-w-xl gap-4 p-6 md:my-16 md:p-8">
      <span
        aria-hidden="true"
        className="grid size-11 place-items-center rounded-capsule bg-soft text-soft-foreground [&_svg]:size-5"
      >
        {icon}
      </span>
      <h1 tabIndex={-1} className="display text-[1.75rem] text-foreground outline-none">
        {title}
      </h1>
      <div className="grid gap-2 text-muted-foreground text-ui">{children}</div>
      {code ? (
        <p className="text-caption text-muted-foreground">
          Reference: <code className="font-mono">{code}</code>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">{actions}</div>
    </section>
  );
}

function TryAgain() {
  const router = useRouter();
  return (
    <button
      type="button"
      className={buttonVariants({ variant: "primary" })}
      onClick={() => void router.invalidate()}
    >
      <RotateCcw aria-hidden="true" />
      Try again
    </button>
  );
}

const smoked = buttonVariants({ variant: "smoked" });

/** A page inside the workspace that failed to load (rendered in the shell's outlet). */
export function WorkspaceRouteError({ error }: ErrorComponentProps) {
  return (
    <MessagePanel
      icon={<CircleAlert />}
      title="This page didn't load"
      code={referenceCode(error)}
      actions={<TryAgain />}
    >
      <p>
        Something went wrong while loading it. Try again; if it keeps happening, reload the page.
      </p>
    </MessagePanel>
  );
}

/** An unknown path under `/app` (inside the shell). */
export function WorkspaceNotFound() {
  return (
    <MessagePanel
      icon={<Compass />}
      title="Page not found"
      actions={
        <Link to="/app/pipeline" className={smoked}>
          Go to the pipeline
        </Link>
      }
    >
      <p>There's no page at this address in the workspace.</p>
    </MessagePanel>
  );
}

/** The workspace itself couldn't open (the session request failed). */
export function WorkspaceLoadError({ error }: ErrorComponentProps) {
  return (
    <AgencyLayout>
      <MessagePanel
        icon={<CircleAlert />}
        title="We couldn't open the workspace"
        code={referenceCode(error)}
        actions={
          <>
            <TryAgain />
            <Link to="/" className={smoked}>
              Back to home
            </Link>
          </>
        }
      >
        <p>The demo workspace didn't respond. Try again in a moment.</p>
      </MessagePanel>
    </AgencyLayout>
  );
}

/** No session, or a session for a vertical this build doesn't serve. */
export function WorkspaceUnavailable({ reason }: { reason: "session" | "brand" }) {
  return (
    <AgencyLayout>
      <MessagePanel
        icon={<Compass />}
        title="This workspace isn't available"
        code={reason === "session" ? "NO_SESSION" : "UNKNOWN_WORKSPACE"}
        actions={
          <Link to="/" className={smoked}>
            Back to home
          </Link>
        }
      >
        <p>Open the demo from the home page to start a new workspace.</p>
      </MessagePanel>
    </AgencyLayout>
  );
}

/** An unknown path outside the workspace. */
export function AgencyNotFound() {
  return (
    <AgencyLayout>
      <MessagePanel
        icon={<Compass />}
        title="We couldn't find that page"
        actions={
          <>
            <Link to="/" className={smoked}>
              Back to home
            </Link>
            <Link to="/app/pipeline" className={buttonVariants({ variant: "ghost" })}>
              Open the demo
            </Link>
          </>
        }
      >
        <p>The address may be mistyped, or the page has moved.</p>
      </MessagePanel>
    </AgencyLayout>
  );
}

/** Anything else the router caught outside the workspace. */
export function AgencyRouteError({ error }: ErrorComponentProps) {
  return (
    <AgencyLayout>
      <MessagePanel
        icon={<CircleAlert />}
        title="Something went wrong"
        code={referenceCode(error)}
        actions={<TryAgain />}
      >
        <p>This page hit a problem. Try again; if it keeps happening, reload the page.</p>
      </MessagePanel>
    </AgencyLayout>
  );
}
