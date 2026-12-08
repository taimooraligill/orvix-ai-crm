import { DirectionProvider } from "@base-ui/react/direction-provider";
import { type ComponentProps, createContext, useContext, useLayoutEffect, useState } from "react";

/**
 * A nested brand scope (ADR-0012 §1): `data-preset` on a subtree re-themes it. Overlays portal to
 * `<body>`, which would drop the scope, so each scope owns a body-level portal host carrying the same
 * `data-preset` (and `dir`); overlays inside the scope render there and keep the brand. The host is
 * a plain block in `<body>`: no transform, filter or backdrop-filter becomes their containing block.
 */

const PortalHost = createContext<HTMLElement | null>(null);

/** The portal container for overlays: the enclosing scope's host, else `<body>`. */
export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalHost) ?? undefined;
}

export interface BrandScopeProps extends ComponentProps<"div"> {
  /** `data-preset` key: `agency`, a vertical key, or a preset key (preview builds). */
  preset: string;
  /** Text direction for the subtree (and its overlays). */
  dir?: "ltr" | "rtl";
}

export function BrandScope({ preset, dir, children, ...props }: BrandScopeProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = document.createElement("div");
    el.setAttribute("data-portal-host", "");
    document.body.append(el);
    setHost(el);
    return () => el.remove();
  }, []);

  useLayoutEffect(() => {
    if (!host) return;
    host.setAttribute("data-preset", preset);
    if (dir) host.setAttribute("dir", dir);
    else host.removeAttribute("dir");
  }, [host, preset, dir]);

  const content = dir ? (
    <DirectionProvider direction={dir}>{children}</DirectionProvider>
  ) : (
    children
  );
  return (
    <div data-preset={preset} dir={dir} {...props}>
      <PortalHost.Provider value={host}>{content}</PortalHost.Provider>
    </div>
  );
}
