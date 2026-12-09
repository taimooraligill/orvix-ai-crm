import {
  type Appearance,
  type ComposerHandle,
  cn,
  Segmented,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  setAppearance,
} from "@orvix-ai-crm/ui";
import { lazy, Suspense, useRef, useState } from "react";
import { useKeyboardBox } from "../chat/viewport";
import { useAppearance, useMediaQuery } from "./hooks";
import { useWorkspace } from "./workspace";

/**
 * The paired panels' contents (design-system §11, ADR-0017 §4). The assistant is the chat widget
 * (ADR-0018, 1.8b), loaded when it first opens (or when the browser is idle) and kept for the
 * whole workspace. Appearance offers the display settings only (D3: mode, surfaces, motion,
 * density, text size; brand customization stays deferred). Text sits on solid cards, never
 * directly on glass (§9).
 */

const AssistantChat = lazy(() => import("../chat/workspace-chat"));
const NewConversationAction = lazy(() =>
  import("../chat/workspace-chat").then((m) => ({ default: m.NewConversationAction })),
);
export const prefetchAssistant = () => void import("../chat/workspace-chat");

export function AssistantOrb({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("assistant-orb size-8", className)} />;
}

/** While the chat code loads: the composer's place, so nothing jumps when it arrives. */
function AssistantLoading() {
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col justify-end gap-3 p-3">
      <Skeleton className="h-12 rounded-[calc(var(--r-control)+0.5rem)]" />
    </div>
  );
}

/** The chat for the desktop panel (its header and footer belong to `SidePanel`). */
export function AssistantBody() {
  const { brand } = useWorkspace();
  return (
    <Suspense fallback={<AssistantLoading />}>
      <AssistantChat brand={brand} />
    </Suspense>
  );
}

/** "New conversation" for the panel or sheet header (from the chat chunk, once it has loaded). */
export function AssistantHeaderActions() {
  const { brand } = useWorkspace();
  return (
    <Suspense fallback={null}>
      <NewConversationAction brand={brand} />
    </Suspense>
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

/**
 * Below 1280 px the panels open as sheets: from the end on tablets, from the bottom on phones.
 * The assistant's sheet hands its scrolling to the chat and keeps the composer pinned at the
 * bottom; on phones it opens on the composer (1.8a gate) and stays above an iOS keyboard (U4).
 */
export function PanelSheets() {
  const { panels, setPanel, brand } = useWorkspace();
  const phone = !useMediaQuery("(min-width: 768px)");
  const side = phone ? "bottom" : "end";
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const keyboard = useKeyboardBox(sheet, phone && panels.ai);
  return (
    <>
      <Sheet open={panels.ai} onOpenChange={(open) => setPanel("ai", open)}>
        <SheetContent
          ref={setSheet}
          side={side}
          closeLabel="Close the assistant"
          initialFocus={phone ? () => composer.current?.element ?? true : undefined}
          className={cn("gap-0 overflow-hidden p-0", phone && "h-[85dvh]")}
          style={
            keyboard
              ? { bottom: keyboard.inset, height: keyboard.height - 8, maxHeight: "none" }
              : undefined
          }
        >
          <SheetHeader className="flex items-center gap-2.5 border-hairline border-b ps-4 pe-14 pt-3.5 pb-3">
            <AssistantOrb />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <SheetTitle>Assistant</SheetTitle>
              <SheetDescription>{brand.name} · Demo</SheetDescription>
            </div>
            <AssistantHeaderActions />
          </SheetHeader>
          <Suspense fallback={<AssistantLoading />}>
            <AssistantChat
              brand={brand}
              composerHandle={composer}
              focusComposer={phone}
              footer={<AssistantFooter />}
            />
          </Suspense>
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
