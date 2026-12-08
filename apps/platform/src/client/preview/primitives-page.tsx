import {
  AmbientLight,
  BrandScope,
  Logo,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  setAppearance,
  ThemeSwitch,
  Toaster,
  ToastProvider,
  TooltipProvider,
} from "@orvix-ai-crm/ui";
import { type ReactNode, useState } from "react";
import { AGENCY_LOGO, SCOPES, scopeByKey } from "./brands";
import { useAppearance } from "./hooks";
import {
  BrandScopesSection,
  ButtonsSection,
  ChoicesSection,
  FieldsSection,
  IdentitySection,
  NavigationSection,
  OverlaysSection,
  SurfacesSection,
} from "./primitives-sections";
import { FocusTour, SpringsSection } from "./primitives-tour";

/**
 * `/__preview/primitives`: the 1.5b review page (PLAN 1.5b gate). Preview builds only. Every
 * primitive in its states (hover and focus forced with `data-force-state`), working overlays, the
 * nested workspace scope (brand, direction, density), a keyboard focus tour and spring demos.
 */

type Dir = "ltr" | "rtl";
type Density = "comfortable" | "compact";

/** Deep-linkable workspace settings: `?workspace=<scope>&dir=rtl&density=compact`. */
function initial() {
  const q = new URLSearchParams(location.search);
  const key = q.get("workspace");
  return {
    scopeKey: SCOPES.some((s) => s.key === key) ? (key as string) : (SCOPES[1]?.key ?? "agency"),
    dir: (q.get("dir") === "rtl" ? "rtl" : "ltr") as Dir,
    density: (q.get("density") === "compact" ? "compact" : "comfortable") as Density,
  };
}

export function PrimitivesPage() {
  const [start] = useState(initial);
  const [scopeKey, setScopeKey] = useState(start.scopeKey);
  const [dir, setDir] = useState<Dir>(start.dir);
  const [density, setDensity] = useState<Density>(start.density);
  const scope = scopeByKey(scopeKey);

  return (
    <TooltipProvider>
      <ToastProvider>
        <AmbientLight data-orvix-preview="" className="min-h-dvh pb-24">
          <Toolbar
            scopeKey={scopeKey}
            onScope={setScopeKey}
            dir={dir}
            onDir={setDir}
            density={density}
            onDensity={setDensity}
          />
          <main className="mx-auto grid max-w-[1240px] grid-cols-[minmax(0,1fr)] gap-14 px-5 pt-12 md:px-8">
            <header className="grid max-w-[62ch] gap-3">
              <p className="eyebrow text-link">Step 1.5b · local review</p>
              <h1 className="display text-hero">Primitives and the craft layer.</h1>
              <p className="text-lede text-muted-foreground">
                Every control in its states, on Base UI, styled only by the generated tokens. The
                workspace below is a nested brand scope: switch its brand, direction and density in
                the toolbar. Overlays opened inside it keep its brand.
              </p>
            </header>
            <BrandScope
              preset={scope.key}
              dir={dir}
              data-density={density}
              data-workspace=""
              className="grid grid-cols-[minmax(0,1fr)] gap-14 rounded-panel border border-hairline bg-canvas p-5 md:p-10"
            >
              <ToastProvider>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {scope.brand ? (
                    <Logo
                      brand={{
                        name: scope.brand.name,
                        mark: scope.brand.mark,
                        wordmark: { lead: scope.brand.lead, trail: scope.brand.trail },
                      }}
                    />
                  ) : (
                    <p className="font-[620] text-foreground">{scope.label}</p>
                  )}
                  <p className="text-caption text-muted-foreground">
                    Workspace scope <code>data-preset="{scope.key}"</code> · {dir.toUpperCase()} ·{" "}
                    {density}
                  </p>
                </div>
                <ButtonsSection />
                <FieldsSection />
                <ChoicesSection />
                <NavigationSection />
                <OverlaysSection />
                <IdentitySection />
                <SurfacesSection />
                <Toaster />
              </ToastProvider>
            </BrandScope>
            <BrandScopesSection workspaceKey={scope.key} />
            <FocusTour />
            <SpringsSection />
          </main>
          <Toaster />
        </AmbientLight>
      </ToastProvider>
    </TooltipProvider>
  );
}

function Toolbar(props: {
  scopeKey: string;
  onScope: (key: string) => void;
  dir: Dir;
  onDir: (dir: Dir) => void;
  density: Density;
  onDensity: (density: Density) => void;
}) {
  const a = useAppearance();
  return (
    <div className="relative z-20 px-3 pt-3 md:sticky md:top-3 md:pt-0">
      <header
        data-view=""
        className="glass mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-5 gap-y-3 rounded-panel px-5 py-3"
      >
        <Logo brand={AGENCY_LOGO} size={22} className="me-auto" />
        <Control label="Mode">
          <Segmented
            label="Mode"
            size="sm"
            value={a.mode}
            onValueChange={(mode) => setAppearance({ mode })}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "system", label: "System" },
            ]}
          />
          <ThemeSwitch />
        </Control>
        <Control label="Workspace brand">
          <Select
            value={props.scopeKey}
            onValueChange={(key) => props.onScope(String(key))}
            items={Object.fromEntries(SCOPES.map((s) => [s.key, s.label]))}
          >
            <SelectTrigger aria-label="Workspace brand" className="h-8 w-52 text-small">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SCOPES.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Control>
        <Control label="Direction">
          <Segmented
            label="Direction"
            size="sm"
            value={props.dir}
            onValueChange={props.onDir}
            options={[
              { value: "ltr", label: "LTR" },
              { value: "rtl", label: "RTL" },
            ]}
          />
        </Control>
        <Control label="Density">
          <Segmented
            label="Density"
            size="sm"
            value={props.density}
            onValueChange={props.onDensity}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </Control>
        <Control label="Surfaces">
          <Segmented
            label="Surfaces"
            size="sm"
            value={a.surfaces}
            onValueChange={(surfaces) => setAppearance({ surfaces })}
            options={[
              { value: "glass", label: "Glass" },
              { value: "solid", label: "Solid" },
            ]}
          />
        </Control>
        <Control label="Motion">
          <Segmented
            label="Motion"
            size="sm"
            value={a.motion}
            onValueChange={(motion) => setAppearance({ motion })}
            options={[
              { value: "full", label: "Full" },
              { value: "reduced", label: "Reduced" },
            ]}
          />
        </Control>
      </header>
    </div>
  );
}

function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className="text-caption text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}
