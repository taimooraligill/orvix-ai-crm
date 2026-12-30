import fontReport from "virtual:orvix-font-report";
import {
  type ContrastCheck,
  describeCheck,
  generateBrandTheme,
  SCALE_NAMES,
  statusChecks,
} from "@orvix-ai-crm/core";
import { type Appearance, setAppearance } from "@orvix-ai-crm/ui";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { AGENCY_SCOPE, AGENCY_TILE, type PreviewScope, SCOPES, scopeByKey } from "./brands";
import { useAppearance, useHtmlVersion, useTokens } from "./hooks";
import { Lockup, Mark, Ratio, Section, Segmented, Swatch } from "./parts";

/**
 * `/__preview/tokens`: the 1.5a review page (PLAN 1.5a gate). Preview builds only. Shows the
 * generated tokens, the two brand layers, type, fonts, surfaces, focus rings and motion.
 */

const NAV = [
  ["layers", "Layers"],
  ["tokens", "Tokens"],
  ["scales", "Scales"],
  ["contrast", "Contrast"],
  ["type", "Type"],
  ["fonts", "Fonts"],
  ["logo", "Logo"],
  ["surfaces", "Surfaces"],
  ["focus", "Focus"],
  ["motion", "Motion"],
] as const;

const KB = (bytes = 0) => `${(bytes / 1000).toFixed(1)} KB`;

export function TokensPage() {
  const appearance = useAppearance();
  const htmlVersion = useHtmlVersion();
  const [scopeKey, setScopeKey] = useState(SCOPES[1]?.key ?? "agency");
  const [pageToo, setPageToo] = useState(false);
  const [glow, setGlow] = useState(0.35);
  const scope = scopeByKey(scopeKey);

  const chooseScope = (key: string) => {
    setScopeKey(key);
    if (pageToo) document.documentElement.setAttribute("data-preset", key);
  };
  const togglePage = (on: boolean) => {
    setPageToo(on);
    document.documentElement.setAttribute("data-preset", on ? scopeKey : "agency");
  };
  const changeGlow = (value: number) => {
    setGlow(value);
    document.documentElement.style.setProperty("--glow", String(value));
  };

  return (
    <div data-orvix-preview="" className="ambient min-h-dvh pb-24">
      <Toolbar
        appearance={appearance}
        scopeKey={scopeKey}
        onScope={chooseScope}
        pageToo={pageToo}
        onPageToo={togglePage}
        glow={glow}
        onGlow={changeGlow}
      />
      <main className="mx-auto grid max-w-[1240px] gap-20 px-5 pt-12 md:px-8">
        <header className="grid max-w-[60ch] gap-3">
          <p className="eyebrow text-link">Step 1.5a · local review</p>
          <h1 className="display text-hero">The token engine, in every brand and mode.</h1>
          <p className="text-lede text-muted-foreground">
            Everything on this page is generated at build time from three brand seeds and checked
            against WCAG 2.2 AA. Switch the mode, the workspace brand and the settings above;
            nothing reloads.
          </p>
        </header>
        <Layers scope={scope} htmlVersion={htmlVersion} />
        <Tokens scope={scope} htmlVersion={htmlVersion} />
        <Scales scope={scope} htmlVersion={htmlVersion} />
        <Contrast scope={scope} />
        <Typography />
        <Fonts />
        <Logo />
        <Surfaces />
        <Focus htmlVersion={htmlVersion} scope={scope} />
        <Motion appearance={appearance} />
      </main>
    </div>
  );
}

function Toolbar(props: {
  appearance: Appearance;
  scopeKey: string;
  onScope: (key: string) => void;
  pageToo: boolean;
  onPageToo: (on: boolean) => void;
  glow: number;
  onGlow: (value: number) => void;
}) {
  const a = props.appearance;
  const brand = AGENCY_SCOPE.brand;
  return (
    <div className="sticky top-3 z-20 px-3">
      <header className="glass mx-auto grid max-w-[1240px] gap-3 rounded-panel px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {brand ? (
            <Lockup mark={brand.mark} lead={brand.lead} trail={brand.trail} size={22} />
          ) : null}
          <nav aria-label="Sections" className="hidden flex-wrap gap-1 lg:flex">
            {NAV.map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className="rounded-capsule px-2.5 py-1 text-small text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              >
                {label}
              </a>
            ))}
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented
            label="Mode"
            name="mode"
            value={a.mode}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "system", label: "System" },
            ]}
            onChange={(mode) => setAppearance({ mode })}
          />
          <label className="flex items-center gap-2 text-caption text-muted-foreground">
            Workspace brand
            <select
              value={props.scopeKey}
              onChange={(e) => props.onScope(e.target.value)}
              className="rounded-control border border-input bg-surface px-3 py-1.5 text-small text-foreground"
            >
              {SCOPES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label} ({s.detail})
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-caption text-muted-foreground">
            <input
              type="checkbox"
              checked={props.pageToo}
              onChange={(e) => props.onPageToo(e.target.checked)}
              className="size-4 accent-(--primary)"
            />
            Theme the page chrome too
          </label>
          <Segmented
            label="Surfaces"
            name="surfaces"
            value={a.surfaces}
            options={[
              { value: "glass", label: "Glass" },
              { value: "solid", label: "Solid" },
            ]}
            onChange={(surfaces) => setAppearance({ surfaces })}
          />
          <Segmented
            label="Motion"
            name="motion"
            value={a.motion}
            options={[
              { value: "full", label: "Full" },
              { value: "reduced", label: "Reduced" },
            ]}
            onChange={(motion) => setAppearance({ motion })}
          />
          <Segmented
            label="Text"
            name="text"
            value={a.text}
            options={[
              { value: "s", label: "S" },
              { value: "m", label: "M" },
              { value: "l", label: "L" },
            ]}
            onChange={(text) => setAppearance({ text })}
          />
          <label className="flex items-center gap-2 text-caption text-muted-foreground">
            Ambient light
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={props.glow}
              onChange={(e) => props.onGlow(Number(e.target.value))}
              className="w-28 accent-(--primary)"
            />
            <span className="w-8 tabular-nums text-foreground">{props.glow.toFixed(2)}</span>
          </label>
        </div>
      </header>
    </div>
  );
}

function Layers({ scope, htmlVersion }: { scope: PreviewScope; htmlVersion: number }) {
  const agencyBrand = AGENCY_SCOPE.brand;
  return (
    <Section
      id="layers"
      index="01"
      eyebrow="Layers"
      title="Two brand layers"
      lede="The agency brand themes the page. A client brand is a nested scope on the workspace: it re-themes only its own subtree, with its own headings and roundness."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <article className="card grid content-start gap-4 self-start p-6">
          <p className="eyebrow text-muted-foreground">Page chrome · agency scope</p>
          {agencyBrand ? (
            <Lockup
              mark={agencyBrand.mark}
              lead={agencyBrand.lead}
              trail={agencyBrand.trail}
              size={28}
            />
          ) : null}
          <h3 className="display text-page-title">Bookings handled with care.</h3>
          <p className="text-muted-foreground">
            The assistant qualifies each inquiry and offers only times your calendar can keep.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="rounded-capsule bg-primary px-5 py-2.5 text-ui font-[600] text-primary-foreground hover:bg-primary-hover"
            >
              Book a demo
            </button>
            <a
              href="#layers"
              className="text-ui font-[550] text-link underline-offset-4 hover:underline"
            >
              How it works
            </a>
            <span className="rounded-capsule bg-soft px-2.5 py-1 text-caption font-[600] text-soft-foreground">
              Measured
            </span>
          </div>
        </article>
        <Workspace scope={scope} htmlVersion={htmlVersion} />
      </div>
    </Section>
  );
}

function Workspace({ scope, htmlVersion }: { scope: PreviewScope; htmlVersion: number }) {
  const items = ["Pipeline", "Catalog", "Calendar", "Knowledge", "Insights"];
  const ref = useRef<HTMLDivElement>(null);
  const t = useTokens(ref, ["--round"], `${scope.key}:${htmlVersion}`);
  return (
    <div
      ref={ref}
      data-preset={scope.key}
      className="overflow-hidden rounded-panel border border-border bg-canvas shadow-float"
    >
      <div className="flex min-h-[360px] flex-col sm:flex-row">
        <nav
          aria-label={`${scope.label} workspace sample`}
          data-surface="sidebar"
          className="grid content-start gap-1 bg-sidebar p-3 text-sidebar-foreground backdrop-blur-[20px] sm:w-52"
        >
          <div className="flex items-center gap-2 px-2 pb-3 pt-1">
            {scope.brand ? <Mark svg={scope.brand.mark} size={20} /> : null}
            <span className="truncate text-small font-[650]">{scope.label}</span>
          </div>
          {items.map((item, i) => (
            <button
              key={item}
              type="button"
              aria-current={i === 0 ? "page" : undefined}
              className={`flex items-center justify-between rounded-control px-3 py-2 text-small ${i === 0 ? "bg-sidebar-active font-[600] text-sidebar-active-foreground" : "text-sidebar-foreground hover:bg-white/8"}`}
            >
              {item}
              <span className={i === 0 ? "text-sidebar-active-foreground" : "text-sidebar-muted"}>
                {[12, 24, 7, 8, 3][i]}
              </span>
            </button>
          ))}
        </nav>
        <div className="grid flex-1 content-start gap-4 p-6">
          <p className="eyebrow text-link">{scope.detail}</p>
          <h3 className="display text-page-title">Pipeline</h3>
          <p className="text-muted-foreground">
            Seven showings this week. Roundness {Number(t["--round"] ?? 0).toFixed(2)},{" "}
            {scope.heading} headings.
          </p>
          <div className="card grid gap-3 p-5">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-small text-muted-foreground">Booked this week</span>
              <span className="kpi">7</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="rounded-capsule bg-primary px-4 py-2 text-ui font-[600] text-primary-foreground hover:bg-primary-hover"
              >
                Approve booking
              </button>
              <a href="#layers" className="text-ui text-link underline-offset-4 hover:underline">
                View lead
              </a>
              <span className="rounded-capsule bg-soft px-2.5 py-1 text-caption font-[600] text-soft-foreground">
                Qualified
              </span>
              <span className="rounded-capsule border border-dashed border-input px-2.5 py-1 text-caption text-muted-foreground">
                Demo
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const TOKEN_GROUPS: readonly { title: string; tokens: readonly [string, string?, number?][] }[] = [
  {
    title: "Surfaces and lines",
    tokens: [
      ["--canvas"],
      ["--surface"],
      ["--surface-2"],
      ["--border"],
      ["--input", "--surface", 3],
    ],
  },
  {
    title: "Text and links",
    tokens: [
      ["--foreground", "--canvas"],
      ["--muted-foreground", "--surface"],
      ["--link", "--canvas"],
      ["--ring", "--canvas", 3],
    ],
  },
  {
    title: "Primary",
    tokens: [
      ["--primary", "--primary-foreground"],
      ["--primary-hi", "--primary-foreground"],
      ["--primary-lo", "--primary-foreground"],
      ["--primary-hover", "--primary-foreground"],
      ["--soft", "--soft-foreground"],
    ],
  },
  {
    title: "Sidebar",
    tokens: [
      ["--sidebar"],
      ["--sidebar-foreground", "--sidebar"],
      ["--sidebar-muted", "--sidebar"],
      ["--sidebar-active", "--sidebar-active-foreground"],
      ["--sidebar-ring", "--sidebar", 3],
    ],
  },
  {
    title: "Glass and light",
    tokens: [["--glass"], ["--glass-border"], ["--bloom-a"], ["--bloom-b"], ["--glow-color"]],
  },
  {
    title: "Status (shared by every brand)",
    tokens: [
      ["--success"],
      ["--danger"],
      ["--danger-text", "--surface"],
      ["--warning"],
      ["--replay"],
    ],
  },
];

function Tokens({ scope, htmlVersion }: { scope: PreviewScope; htmlVersion: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const names = useMemo(
    () => [
      ...new Set(TOKEN_GROUPS.flatMap((g) => g.tokens.flatMap(([a, b]) => (b ? [a, b] : [a])))),
    ],
    [],
  );
  const t = useTokens(ref, names, `${scope.key}:${htmlVersion}`);
  return (
    <Section
      id="tokens"
      index="02"
      eyebrow="Tokens"
      title="Semantic colour, per brand and mode"
      lede={`The ${scope.label} scope in the current mode. Badges show the measured contrast of the pair each token is used in.`}
    >
      <div ref={ref} data-preset={scope.key} className="card grid gap-8 p-6">
        {TOKEN_GROUPS.map((group) => (
          <div key={group.title} className="grid gap-3">
            <h3 className="text-ui font-[650]">{group.title}</h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {group.tokens.map(([name, pair, min]) => (
                <Swatch
                  key={name}
                  name={name}
                  value={t[name]}
                  note={pair ? <Ratio fg={t[name]} bg={t[pair]} min={min ?? 4.5} /> : null}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

const STEPS = ["Background", "", "Fill", "", "", "Border", "", "", "Solid", "", "Text", ""].map(
  (role, i) => ({ step: i + 1, role }),
);

function Scales({ scope, htmlVersion }: { scope: PreviewScope; htmlVersion: number }) {
  const ref = useRef<HTMLElement>(null);
  const names = SCALE_NAMES.flatMap((s) => [
    ...Array.from({ length: 12 }, (_, i) => `--${s}-${i + 1}`),
    `--${s}-contrast`,
  ]);
  const t = useTokens(ref, names, `${scope.key}:${htmlVersion}`);
  return (
    <Section
      id="scales"
      index="03"
      eyebrow="Scales"
      title="Twelve steps for every brand colour"
      lede="Primary, secondary and a neutral from the tint, generated separately for light and dark. Steps 8, 11 and 12 are fitted to their contrast targets."
    >
      <section
        ref={ref}
        data-preset={scope.key}
        aria-label="Brand colour steps"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a horizontally scrolling region must take keyboard focus to be scrolled (WCAG 2.1.1).
        tabIndex={0}
        className="card grid gap-6 overflow-x-auto p-6"
      >
        <div className="grid min-w-[760px] grid-cols-[6rem_repeat(12,minmax(0,1fr))] gap-1.5 text-caption text-muted-foreground">
          <span />
          {STEPS.map(({ step, role }) => (
            <span key={step} className="grid gap-0.5">
              <span className="font-[650] text-foreground">{step}</span>
              <span>{role || " "}</span>
            </span>
          ))}
        </div>
        {SCALE_NAMES.map((s) => (
          <div
            key={s}
            className="grid min-w-[760px] grid-cols-[6rem_repeat(12,minmax(0,1fr))] items-center gap-1.5"
          >
            <span className="text-small font-[600] capitalize">{s}</span>
            {Array.from({ length: 12 }, (_, i) => {
              const step = i + 1;
              return (
                <div
                  key={step}
                  title={`--${s}-${step} ${t[`--${s}-${step}`] ?? ""}`}
                  className="grid h-12 place-items-center rounded-control text-caption font-[650]"
                  style={{
                    background: `var(--${s}-${step})`,
                    color: step === 9 || step === 10 ? `var(--${s}-contrast)` : "transparent",
                  }}
                >
                  Aa
                </div>
              );
            })}
          </div>
        ))}
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-small text-muted-foreground">
          {SCALE_NAMES.map((s) => (
            <span key={s} className="flex items-center gap-2">
              <span className="capitalize">{s}</span>
              11 on 1 <Ratio fg={t[`--${s}-11`]} bg={t[`--${s}-1`]} />
              12 on 2 <Ratio fg={t[`--${s}-12`]} bg={t[`--${s}-2`]} />8 on 1{" "}
              <Ratio fg={t[`--${s}-8`]} bg={t[`--${s}-1`]} min={3} />
            </span>
          ))}
        </div>
      </section>
    </Section>
  );
}

function Contrast({ scope }: { scope: PreviewScope }) {
  const result = useMemo(() => generateBrandTheme(scope.seeds), [scope]);
  const checks: readonly ContrastCheck[] = result.ok ? result.theme.checks : result.checks;
  const status = useMemo(() => statusChecks(), []);
  const all = [...checks, ...status];
  const failures = all.filter((c) => !c.ok);
  const tightest = [...all].sort((a, b) => a.ratio / a.min - b.ratio / b.min)[0];
  return (
    <Section
      id="contrast"
      index="04"
      eyebrow="Contrast"
      title="Every pair, checked before it ships"
      lede="The generator refuses to emit a theme with a failing pair; white-label validation and the build fail with the pair named. These are this brand's checks, in both modes."
    >
      <div className="card grid gap-5 p-6">
        <div className="flex flex-wrap gap-6">
          <Stat label="Checks" value={String(all.length)} />
          <Stat label="Failures" value={String(failures.length)} />
          <Stat
            label="Tightest pair"
            value={tightest ? `${tightest.ratio.toFixed(2)}:1` : "–"}
            detail={tightest ? `${tightest.scope} · ${tightest.label} (min ${tightest.min})` : ""}
          />
        </div>
        {failures.length > 0 ? (
          <ul className="grid gap-1 text-small text-danger-text">
            {failures.map((f) => (
              <li key={`${f.scope}${f.label}`}>{describeCheck(f)}</li>
            ))}
          </ul>
        ) : null}
        <details className="group">
          <summary className="cursor-pointer text-ui font-[600] text-link">
            Show all {all.length} checks
          </summary>
          <div className="mt-4 grid gap-x-8 gap-y-1 text-small md:grid-cols-2">
            {all.map((c) => (
              <div
                key={`${c.scope}-${c.label}`}
                className="flex items-baseline justify-between gap-3 border-b border-hairline py-1.5"
              >
                <span className="text-muted-foreground">
                  <span className="text-foreground">{c.scope}</span> · {c.label}
                </span>
                <span className="tabular-nums">
                  {c.ratio.toFixed(2)} <span className="text-muted-foreground">/ {c.min}</span>
                </span>
              </div>
            ))}
          </div>
        </details>
      </div>
    </Section>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      <span className="kpi">{value}</span>
      {detail ? <span className="text-caption text-muted-foreground">{detail}</span> : null}
    </div>
  );
}

const TYPE_ROLES: readonly { role: string; spec: string; node: ReactNode }[] = [
  {
    role: "Hero",
    spec: "Display · clamp(2.9–4.7rem) · 560 · −0.014em (Modern 2.6–3.9rem · 680 · −0.035em)",
    node: <p className="display text-hero">Every booking, confirmed.</p>,
  },
  {
    role: "Section",
    spec: "Display · clamp(2–2.9rem)",
    node: <p className="display text-section">Qualified leads, booked.</p>,
  },
  {
    role: "Page title",
    spec: "Display · 2rem",
    node: <p className="display text-page-title">Pipeline</p>,
  },
  {
    role: "Lede",
    spec: "Inter 400 · 1.15rem / 1.55 · secondary",
    node: (
      <p className="text-lede text-muted-foreground">
        A calm assistant that answers from your own documents.
      </p>
    ),
  },
  {
    role: "Body",
    spec: "Inter 400 · 1rem / 1.5",
    node: (
      <p>Showings are confirmed only after you approve them, so the calendar never double-books.</p>
    ),
  },
  {
    role: "UI label",
    spec: "Inter 520–650 · 0.875rem",
    node: <p className="text-ui font-[560]">Approve booking</p>,
  },
  {
    role: "Small · caption",
    spec: "0.8125rem · 0.75rem",
    node: (
      <p className="text-small">
        Updated 2 minutes ago · <span className="text-caption">Demo data</span>
      </p>
    ),
  },
  {
    role: "Eyebrow",
    spec: "Inter 650 · 0.6875rem · +0.14em",
    node: <p className="eyebrow text-link">How it works</p>,
  },
  {
    role: "KPI",
    spec: "Inter 680 · 1.75rem · tabular",
    node: <p className="kpi">1,284 · 96.4%</p>,
  },
];

function Typography() {
  const modern = SCOPES.find((s) => s.heading === "sans") ?? AGENCY_SCOPE;
  return (
    <Section
      id="type"
      index="05"
      eyebrow="Type"
      title="Direction B: a serif voice, a clear interface"
      lede="Source Serif 4 for headlines of 28 px and up, Inter for everything else. A brand can choose Modern (sans) headings; the scope switches them."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {[AGENCY_SCOPE, modern].map((s) => (
          <article
            key={s.key}
            data-preset={s.key}
            className="card grid content-start gap-5 bg-canvas p-6"
          >
            <p className="eyebrow text-muted-foreground">
              {s.label} · {s.heading === "serif" ? "Classic" : "Modern"} headings
            </p>
            {TYPE_ROLES.map((r) => (
              <div key={r.role} className="grid gap-1 border-b border-hairline pb-4">
                <span className="text-caption text-muted-foreground">
                  <span className="font-[600] text-foreground">{r.role}</span> · {r.spec}
                </span>
                {r.node}
              </div>
            ))}
          </article>
        ))}
      </div>
    </Section>
  );
}

function Fonts() {
  const r = fontReport;
  const inter = r["inter-latin-wght-normal"] ?? 0;
  const cuts = [
    {
      title: "Optical size",
      family: "var(--font-serif)",
      latin: r["source-serif-4-latin-opsz-normal"],
      ext: r["source-serif-4-latin-ext-opsz-normal"],
      note: "The display cut sharpens with size: finer hairlines and tighter spacing in headlines. Chosen (owner, 1.5a).",
    },
    {
      title: "Weight only",
      family: '"Source Serif 4 Weight Only", "Source Serif 4 Fallback", ui-serif, Georgia, serif',
      latin: r["source-serif-4-latin-wght-normal"],
      ext: r["source-serif-4-latin-ext-wght-normal"],
      note: "One text cut at every size: sturdier and slightly wider in headlines. Less than half the bytes. Not used.",
    },
  ];
  return (
    <Section
      id="fonts"
      index="06"
      eyebrow="Fonts · decided at the 1.5a gate"
      title="Source Serif 4: the optical-size file"
      lede="Chosen for the headline voice: the display cut refines as it grows. The weight-only file stays here for comparison. Inter uses its weight-only file everywhere."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {cuts.map((c) => (
          <article key={c.title} className="card grid content-start gap-5 p-6">
            <header className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-ui font-[650]">{c.title}</h3>
                <span className="text-small tabular-nums text-muted-foreground">
                  Latin {KB(c.latin)} · Latin Extended {KB(c.ext)}
                </span>
              </div>
              <p className="text-small text-muted-foreground">{c.note}</p>
              <p className="text-small">
                First load with Inter:{" "}
                <strong className="tabular-nums">{KB(inter + (c.latin ?? 0))}</strong>
              </p>
            </header>
            {[72, 48, 32, 22].map((size) => (
              <p
                key={size}
                className="leading-[1.08] tracking-[-0.014em] text-balance"
                style={{ fontFamily: c.family, fontSize: size, fontWeight: 560 }}
              >
                {size >= 48
                  ? "Bookings handled with care."
                  : "Grounded answers, cited from your own documents."}
                <span className="ms-2 align-middle font-sans text-caption font-[500] tracking-normal text-muted-foreground">
                  {size}px
                </span>
              </p>
            ))}
          </article>
        ))}
      </div>
      <FallbackOverlay />
    </Section>
  );
}

function FallbackOverlay() {
  const samples = [
    {
      web: "var(--font-sans)",
      fallback: '"Inter Fallback"',
      text: "Showings are confirmed only after you approve them.",
      size: 18,
      weight: 400,
    },
    {
      web: "var(--font-serif)",
      fallback: '"Source Serif 4 Fallback"',
      text: "Bookings handled with care.",
      size: 40,
      weight: 560,
    },
  ];
  return (
    <div className="card grid gap-4 p-6">
      <h3 className="text-ui font-[650]">Metric-matched fallbacks</h3>
      <p className="text-small text-muted-foreground">
        The web font (link colour) drawn over its local fallback (danger colour), sized with
        size-adjust and ascent/descent overrides measured from the font files. Lines stay where they
        are while the font loads.
      </p>
      {samples.map((s) => (
        <div
          key={s.fallback}
          className="relative"
          style={{ fontSize: s.size, fontWeight: s.weight, lineHeight: 1.4 }}
        >
          <p
            aria-hidden="true"
            className="text-danger-text opacity-70"
            style={{ fontFamily: s.fallback }}
          >
            {s.text}
          </p>
          <p
            className="absolute inset-0 text-link mix-blend-normal opacity-80"
            style={{ fontFamily: s.web }}
          >
            {s.text}
          </p>
        </div>
      ))}
    </div>
  );
}

function Logo() {
  const agencyBrand = AGENCY_SCOPE.brand;
  const vertical = SCOPES[1];
  if (!agencyBrand) return null;
  return (
    <Section
      id="logo"
      index="07"
      eyebrow="Logo"
      title="Mark 1 · Orbit gap"
      lede="The ink follows the text colour and the node follows the brand's link colour, so the mark works in any brand and mode. The tile is the favicon and app icon."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <article className="card grid content-start gap-5 p-6">
          <h3 className="text-ui font-[650]">Mark · 20, 24, 32, 48 px</h3>
          <div className="flex items-end gap-5 text-foreground">
            {[20, 24, 32, 48].map((s) => (
              <Mark key={s} svg={agencyBrand.mark} size={s} />
            ))}
          </div>
          <h3 className="text-ui font-[650]">Lockup</h3>
          <Lockup
            mark={agencyBrand.mark}
            lead={agencyBrand.lead}
            trail={agencyBrand.trail}
            size={32}
          />
        </article>
        <article className="card grid content-start gap-5 p-6">
          <h3 className="text-ui font-[650]">Tile · 16, 32, 64 px</h3>
          <div className="flex items-end gap-5">
            {[16, 32, 64].map((s) => (
              <Mark key={s} svg={AGENCY_TILE} size={s} />
            ))}
          </div>
          <p className="text-small text-muted-foreground">
            Minimum sizes: mark 20 px, tile 16 px. Clear space: at least the node's diameter.
          </p>
        </article>
        {vertical?.brand ? (
          <article
            data-preset={vertical.key}
            className="card grid content-start gap-5 bg-canvas p-6"
          >
            <h3 className="text-ui font-[650]">{vertical.label} · its own scope</h3>
            <Lockup
              mark={vertical.brand.mark}
              lead={vertical.brand.lead}
              trail={vertical.brand.trail}
              size={32}
            />
            <span className="w-fit rounded-capsule border border-dashed border-input px-2.5 py-1 text-caption text-muted-foreground">
              Demo brand
            </span>
          </article>
        ) : null}
      </div>
    </Section>
  );
}

function Surfaces() {
  return (
    <Section
      id="surfaces"
      index="08"
      eyebrow="Surfaces and light"
      title="Restrained depth"
      lede="Glass only on navigation and floating panels, never under long text. At most three blurred layers at once, one glowing action per view, no neon and no glow on text."
    >
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Surface title="Canvas" className="bg-canvas border border-border rounded-surface">
          The page. A tint of the brand in light mode; deep charcoal in dark.
        </Surface>
        <Surface title="Card" className="card">
          Surface, hairline border, inset highlight and a soft shadow.
        </Surface>
        <Surface title="Raised" className="bg-surface-2 border border-border rounded-surface">
          Nested areas inside cards: filters, quoted text.
        </Surface>
        <Surface title="Floating panel" className="panel">
          Drawers and sheets: the larger radius and the float shadow.
        </Surface>
        <div className="relative overflow-hidden rounded-surface border border-border">
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                "repeating-linear-gradient(90deg, #000 0 14px, #fff 14px 28px), var(--canvas)",
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-6 top-6 h-10 rounded-capsule bg-primary-hi"
          />
          <div className="glass relative m-4 mt-10 grid gap-2 rounded-panel p-5">
            <h3 className="text-ui font-[650]">Glass over the worst case</h3>
            <p className="text-small text-muted-foreground">
              Black and white stripes and the brightest button underneath; text stays readable.
              "Solid" in the toolbar (and reduced transparency) turns it opaque.
            </p>
          </div>
        </div>
        <div
          data-surface="sidebar"
          className="grid content-start gap-2 rounded-surface bg-sidebar p-5 text-sidebar-foreground backdrop-blur-[20px]"
        >
          <h3 className="text-ui font-[650]">Branded sidebar</h3>
          <p className="text-small text-sidebar-muted">
            Solid secondary colour in light mode; smoked glass over the ambient light in dark.
          </p>
          <span className="w-fit rounded-capsule bg-sidebar-active px-3 py-1 text-small font-[600] text-sidebar-active-foreground">
            Active item
          </span>
        </div>
      </div>
    </Section>
  );
}

function Surface({
  title,
  className,
  children,
}: {
  title: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div className={`grid content-start gap-2 p-5 ${className}`}>
      <h3 className="text-ui font-[650]">{title}</h3>
      <p className="text-small text-muted-foreground">{children}</p>
    </div>
  );
}

function Focus({ scope, htmlVersion }: { scope: PreviewScope; htmlVersion: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const t = useTokens(
    ref,
    ["--ring", "--sidebar-ring", "--canvas", "--surface", "--surface-2", "--sidebar"],
    `${scope.key}:${htmlVersion}`,
  );
  const light = document.documentElement.getAttribute("data-mode") === "light";
  const spots: {
    label: string;
    className: string;
    ring?: string;
    bg?: string;
    sidebar?: boolean;
  }[] = [
    {
      label: "Canvas",
      className: "bg-canvas border border-border rounded-surface",
      ring: t["--ring"],
      bg: t["--canvas"],
    },
    { label: "Card", className: "card", ring: t["--ring"], bg: t["--surface"] },
    {
      label: "Raised",
      className: "bg-surface-2 rounded-surface",
      ring: t["--ring"],
      bg: t["--surface-2"],
    },
    {
      label: "Sidebar",
      className: "bg-sidebar text-sidebar-foreground rounded-surface backdrop-blur-[20px]",
      ring: t["--sidebar-ring"],
      bg: light ? t["--sidebar"] : t["--canvas"],
      sidebar: true,
    },
    { label: "Glass", className: "glass rounded-panel", ring: t["--ring"] },
  ];
  return (
    <Section
      id="focus"
      index="09"
      eyebrow="Focus"
      title="A visible ring on every surface"
      lede="Press Tab through the buttons below. The ring is a 2 px outline at 2 px offset, at least 3:1 against the surface. The sidebar has its own fitted ring; forced-colors mode uses the system highlight."
    >
      <div ref={ref} data-preset={scope.key} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {spots.map((s) => (
          <div
            key={s.label}
            data-surface={s.sidebar ? "sidebar" : undefined}
            className={`grid content-start gap-3 p-5 ${s.className}`}
          >
            <span className="text-ui font-[650]">{s.label}</span>
            <button
              type="button"
              className="w-fit rounded-capsule border border-input px-4 py-2 text-ui"
            >
              Focus me
            </button>
            <span className="flex items-center gap-1.5 text-caption opacity-80">
              {s.ring} <Ratio fg={s.ring} bg={s.bg} min={3} />
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Motion({ appearance }: { appearance: Appearance }) {
  const [on, setOn] = useState(false);
  const reduced =
    appearance.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tracks = [
    {
      name: "Snappy spring",
      spec: "465 ms · indicators, lenses, toasts",
      className: "duration-[465ms] ease-spring",
    },
    {
      name: "Smooth spring",
      spec: "685 ms · panels, drawers, moving cards",
      className: "duration-[685ms] ease-spring-soft",
    },
    {
      name: "Standard ease",
      spec: "220 ms · colour and fades",
      className: "duration-[220ms] ease-standard",
    },
  ];
  return (
    <Section
      id="motion"
      index="10"
      eyebrow="Motion"
      title="Springs in pure CSS"
      lede="Only transform and opacity move. Mode changes cross-fade through a View Transition. Reduced motion (the OS setting or the toolbar) collapses every transition except functional progress."
    >
      <div className="card grid gap-5 p-6">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setOn((v) => !v)}
            className="rounded-capsule bg-primary px-5 py-2.5 text-ui font-[600] text-primary-foreground hover:bg-primary-hover"
          >
            Play
          </button>
          <span className="text-small text-muted-foreground">
            Motion is {reduced ? "reduced: changes are instant" : "full"}.
          </span>
        </div>
        {tracks.map((t) => (
          <div key={t.name} className="grid gap-2">
            <span className="text-small">
              <span className="font-[600]">{t.name}</span>{" "}
              <span className="text-muted-foreground">· {t.spec}</span>
            </span>
            <div className="relative h-9 rounded-capsule bg-surface-2">
              <span
                className={`absolute top-1 start-1 size-7 rounded-capsule bg-primary shadow-card transition-transform ${t.className}`}
                style={{
                  transform: on ? "translateX(calc(min(60vw, 900px) - 2.5rem))" : "translateX(0)",
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
