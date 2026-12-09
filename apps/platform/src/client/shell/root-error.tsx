import { buttonVariants, cn } from "@orvix-ai-crm/ui";
import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * The last resort, outside the router and its providers: plain markup on the page's tokens, with a
 * reload button. Logged to the console for local debugging.
 */
export class RootErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("Unhandled error", error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-4 px-6">
        <h1 className="display text-[1.75rem] text-foreground">Something went wrong</h1>
        <p className="text-muted-foreground text-ui">Reload the page to continue.</p>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "primary" }), "justify-self-start")}
          onClick={() => location.reload()}
        >
          Reload
        </button>
      </main>
    );
  }
}
