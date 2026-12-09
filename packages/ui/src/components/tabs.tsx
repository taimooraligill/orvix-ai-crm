import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "../lib/cn";

/**
 * Spotlight tabs (design-system §11, kept by the owner): the active tab gets a 2 px light bar on
 * its top edge and a soft cone below; the beam springs between tabs (`--spring`). Base UI Tabs:
 * `tablist` / `tab` / `tabpanel`, arrow keys, and activation on focus. A list wider than its
 * container scrolls sideways (the beam follows the scroll).
 */
export function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("grid gap-4", className)} {...props} />;
}

export function TabsList({
  className,
  children,
  activateOnFocus = true,
  ...props
}: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      activateOnFocus={activateOnFocus}
      className={cn(
        "relative flex items-stretch gap-1 overflow-x-auto border-border border-b pt-(--spotlight-gutter) [--spotlight-gutter:0.75rem] [scrollbar-width:none]",
        className,
      )}
      {...props}
    >
      {children}
      <TabsPrimitive.Indicator data-slot="tabs-beam" className="spotlight-beam" />
    </TabsPrimitive.List>
  );
}

export function TabsTab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-tab"
      className={cn(
        "relative z-[1] inline-flex h-[max(1.5rem,calc(2.75rem*var(--space)))] items-center gap-2 rounded-t-control px-4 font-[560] text-muted-foreground text-ui pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        "transition-[color,background-color,border-color] duration-(--d1) ease-standard hover:text-foreground data-active:text-foreground",
        "data-disabled:cursor-not-allowed data-disabled:opacity-50 focus-visible:-outline-offset-2 [&_svg]:size-4",
        className,
      )}
      {...props}
    />
  );
}

export function TabsPanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-panel"
      className={cn("rounded-control focus-visible:outline-offset-4", className)}
      {...props}
    />
  );
}
