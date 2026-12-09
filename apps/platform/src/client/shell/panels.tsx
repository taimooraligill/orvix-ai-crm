import {
  type Appearance,
  cn,
  Segmented,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  setAppearance,
} from "@orvix-ai-crm/ui";
import { term } from "./brands";
import { useAppearance, useMediaQuery } from "./hooks";
import { useWorkspace } from "./workspace";

/**
 * The paired panels' contents (design-system §11, ADR-0017 §4). The assistant drawer is a
 * placeholder that 1.8 fills; Appearance offers the display settings only (D3: mode, surfaces,
 * motion, density, text size; brand customization stays deferred). Text sits on solid cards,
 * never directly on glass (§9).
 */

export function AssistantOrb({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("assistant-orb size-8", className)} />;
}

export function AssistantBody() {
  const { brand } = useWorkspace();
  const lower = (s: string) => s.toLocaleLowerCase(brand.locale);
  return (
    <div className="card grid gap-3 p-4">
      <div className="flex items-center gap-2">
        <StatusBadge tone="demo">Demo</StatusBadge>
      </div>
      <p className="text-foreground text-ui">
        Ask about {lower(term(brand, "lead"))}, {lower(term(brand, "booking"))} and{" "}
        {lower(term(brand, "catalogItem"))}. Answers cite your knowledge base.
      </p>
      <p className="text-muted-foreground text-small">
        The conversation opens here, beside your pages, so the board stays in view.
      </p>
    </div>
  );
}

export function AssistantFooter() {
  return (
    <p className="text-center text-caption text-muted-foreground">
      Bookings always wait for your approval.
    </p>
  );
}

type Option<K extends keyof Appearance> = { value: Appearance[K]; label: string };

const SETTINGS: {
  [K in keyof Appearance]: { label: string; options: Option<K>[] };
} = {
  mode: {
    label: "Mode",
    options: [
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
      { value: "system", label: "System" },
    ],
  },
  surfaces: {
    label: "Surfaces",
    options: [
      { value: "glass", label: "Glass" },
      { value: "solid", label: "Solid" },
    ],
  },
  motion: {
    label: "Motion",
    options: [
      { value: "full", label: "Full" },
      { value: "reduced", label: "Reduced" },
    ],
  },
  density: {
    label: "Density",
    options: [
      { value: "comfortable", label: "Comfortable" },
      { value: "compact", label: "Compact" },
    ],
  },
  text: {
    label: "Text size",
    options: [
      { value: "s", label: "S" },
      { value: "m", label: "M" },
      { value: "l", label: "L" },
    ],
  },
};

function Setting<K extends keyof Appearance>({ name, value }: { name: K; value: Appearance[K] }) {
  const { label, options } = SETTINGS[name];
  return (
    <div className="grid gap-2">
      <p className="font-[600] text-foreground text-small">{label}</p>
      <Segmented<Appearance[K]>
        label={label}
        value={value}
        size="sm"
        options={options}
        onValueChange={(next) => setAppearance({ [name]: next } as Partial<Appearance>)}
      />
    </div>
  );
}

export function AppearanceBody() {
  const appearance = useAppearance();
  return (
    <div className="card grid gap-4 p-4">
      <Setting name="mode" value={appearance.mode} />
      <Setting name="surfaces" value={appearance.surfaces} />
      <Setting name="motion" value={appearance.motion} />
      <Setting name="density" value={appearance.density} />
      <Setting name="text" value={appearance.text} />
      <p className="text-caption text-muted-foreground">
        Solid surfaces and reduced motion also follow your system settings.
      </p>
    </div>
  );
}

/** Below 1280 px the panels open as sheets: from the end on tablets, from the bottom on phones. */
export function PanelSheets() {
  const { panels, setPanel, brand } = useWorkspace();
  const phone = !useMediaQuery("(min-width: 768px)");
  const side = phone ? "bottom" : "end";
  return (
    <>
      <Sheet open={panels.ai} onOpenChange={(open) => setPanel("ai", open)}>
        <SheetContent side={side} closeLabel="Close the assistant">
          <SheetHeader className="flex items-center gap-2.5">
            <AssistantOrb />
            <div className="grid gap-0.5">
              <SheetTitle>Assistant</SheetTitle>
              <SheetDescription>{brand.name} · Demo</SheetDescription>
            </div>
          </SheetHeader>
          <AssistantBody />
          <AssistantFooter />
        </SheetContent>
      </Sheet>
      <Sheet open={panels.appearance} onOpenChange={(open) => setPanel("appearance", open)}>
        <SheetContent side={side} closeLabel="Close appearance">
          <SheetHeader>
            <SheetTitle>Appearance</SheetTitle>
            <SheetDescription>Saved on this device</SheetDescription>
          </SheetHeader>
          <AppearanceBody />
        </SheetContent>
      </Sheet>
    </>
  );
}
