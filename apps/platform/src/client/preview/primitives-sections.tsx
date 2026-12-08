import {
  Avatar,
  BrandScope,
  Button,
  type ButtonVariant,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Kbd,
  KbdGroup,
  Logo,
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
  Radio,
  RadioGroup,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  type SheetSide,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  StatusBadge,
  Switch,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  Textarea,
  ThemeSwitch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useToast,
} from "@orvix-ai-crm/ui";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import CalendarClock from "lucide-react/icons/calendar-clock";
import Copy from "lucide-react/icons/copy";
import EllipsisVertical from "lucide-react/icons/ellipsis-vertical";
import Info from "lucide-react/icons/info";
import Settings2 from "lucide-react/icons/settings-2";
import { type ReactNode, useState } from "react";
import { AGENCY_LOGO, scopeByKey } from "./brands";

/** Sections of `/__preview/primitives` (preview builds only). Each section is its own view. */

const AGENTS = realEstate.booking.resources;
const noop = () => {};

export function Block(props: {
  id: string;
  eyebrow: string;
  title: string;
  lede?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={props.id}
      data-view=""
      aria-labelledby={`${props.id}-title`}
      className="grid scroll-mt-28 grid-cols-[minmax(0,1fr)] gap-5"
    >
      <header className="grid max-w-[68ch] gap-1.5">
        <p className="eyebrow text-link">{props.eyebrow}</p>
        <h2
          id={`${props.id}-title`}
          className="font-[640] text-[1.375rem] text-foreground tracking-[-0.01em]"
        >
          {props.title}
        </h2>
        {props.lede ? <p className="text-muted-foreground text-ui">{props.lede}</p> : null}
      </header>
      {props.children}
    </section>
  );
}

/** A states matrix: one row per subject, one column per state. */
function Matrix(props: {
  caption: string;
  states: readonly string[];
  rows: { label: string; cells: ReactNode[] }[];
  /** Top-align rows whose cells grow (field errors), so the controls stay level. */
  top?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-surface border border-border bg-surface">
      <table className="w-full min-w-[46rem] border-collapse text-ui">
        <caption className="sr-only">{props.caption}</caption>
        <thead>
          <tr className="border-border border-b">
            <th
              scope="col"
              className="px-4 py-2.5 text-start font-[600] text-caption text-muted-foreground"
            >
              &nbsp;
            </th>
            {props.states.map((s) => (
              <th
                key={s}
                scope="col"
                className="px-4 py-2.5 text-start font-[600] text-caption text-muted-foreground"
              >
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row) => (
            <tr key={row.label} className="border-border border-b last:border-b-0">
              <th
                scope="row"
                className={`whitespace-nowrap px-4 text-start font-[560] text-foreground ${props.top ? "pt-[1.375rem] pb-3 align-top" : "py-3"}`}
              >
                {row.label}
              </th>
              {row.cells.map((cell, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed columns.
                <td key={i} className={`px-3 py-3 ${props.top ? "align-top" : "align-middle"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BUTTON_STATES = ["Default", "Hover", "Focus", "Disabled", "Loading"] as const;
const stateProps = (state: (typeof BUTTON_STATES)[number]) =>
  state === "Hover"
    ? { "data-force-state": "hover" }
    : state === "Focus"
      ? { "data-force-state": "focus" }
      : state === "Disabled"
        ? { disabled: true }
        : state === "Loading"
          ? { loading: true }
          : {};

const VARIANTS: { variant: ButtonVariant; label: string; text: string }[] = [
  { variant: "primary", label: "Primary capsule", text: "Book a showing" },
  { variant: "smoked", label: "Smoked", text: "Reschedule" },
  { variant: "ghost", label: "Ghost", text: "View lead" },
  { variant: "link", label: "Link", text: "See all listings" },
  { variant: "danger", label: "Danger", text: "Cancel booking" },
];

export function ButtonsSection() {
  return (
    <Block
      id="buttons"
      eyebrow="Buttons"
      title="Capsules, in every state"
      lede="Hover and focus are forced with data-force-state for review; the live buttons below react to pointer and keyboard. Loading keeps focus and announces busy."
    >
      <Matrix
        caption="Button variants by state"
        states={BUTTON_STATES}
        rows={VARIANTS.map((v) => ({
          label: v.label,
          cells: BUTTON_STATES.map((s) => (
            <Button key={s} variant={v.variant} {...stateProps(s)}>
              {s === "Loading" && v.variant === "primary" ? "Booking…" : v.text}
            </Button>
          )),
        }))}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button glow data-tour="Primary action (the one underglow in this view)">
          <CalendarClock aria-hidden="true" />
          Book a showing
        </Button>
        <Button variant="smoked">Smoked</Button>
        <Button variant="ghost">Ghost</Button>
        <Separator orientation="vertical" className="h-6" />
        <Button size="sm">Small</Button>
        <Button size="md" variant="smoked">
          Medium
        </Button>
        <Button size="lg" variant="smoked">
          Large
        </Button>
        <Separator orientation="vertical" className="h-6" />
        <IconButton label="Copy link">
          <Copy aria-hidden="true" />
        </IconButton>
        <IconButton label="Settings" variant="smoked">
          <Settings2 aria-hidden="true" />
        </IconButton>
        <IconButton label="More actions">
          <EllipsisVertical aria-hidden="true" />
        </IconButton>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="success">Booked</StatusBadge>
        <StatusBadge tone="danger">Slot taken</StatusBadge>
        <StatusBadge tone="warning">Awaiting approval</StatusBadge>
        <StatusBadge tone="replay">Replay</StatusBadge>
        <StatusBadge tone="demo">Demo</StatusBadge>
        <StatusBadge tone="live">Live</StatusBadge>
        <StatusBadge tone="neutral">Draft</StatusBadge>
      </div>
    </Block>
  );
}

const FIELD_STATES = ["Default", "Hover", "Focus", "Disabled", "Invalid"] as const;

function FieldCell({
  state,
  kind,
}: {
  state: (typeof FIELD_STATES)[number];
  kind: "input" | "textarea" | "select";
}) {
  const force = state === "Hover" ? "hover" : state === "Focus" ? "focus" : undefined;
  const label = `${kind === "input" ? "Email" : kind === "textarea" ? "Notes" : "Agent"} (${state.toLowerCase()})`;
  return (
    <Field invalid={state === "Invalid"} disabled={state === "Disabled"} className="w-40">
      {kind === "input" ? (
        <Input
          aria-label={label}
          data-force-state={force}
          defaultValue={state === "Invalid" ? "maya@" : "maya@cr.co"}
        />
      ) : kind === "textarea" ? (
        <Textarea
          aria-label={label}
          data-force-state={force}
          rows={2}
          defaultValue="Prefers mornings."
        />
      ) : (
        <Select
          defaultValue={AGENTS[0]?.key}
          items={Object.fromEntries(AGENTS.map((a) => [a.key, a.name]))}
          disabled={state === "Disabled"}
        >
          <SelectTrigger aria-label={label} data-force-state={force}>
            <SelectValue />
          </SelectTrigger>
        </Select>
      )}
      {state === "Invalid" ? (
        <FieldError>{kind === "input" ? "Enter a full email address." : "Required."}</FieldError>
      ) : null}
    </Field>
  );
}

export function FieldsSection() {
  const [agent, setAgent] = useState(AGENTS[0]?.key ?? "");
  return (
    <Block
      id="fields"
      eyebrow="Fields"
      title="Inputs, text areas and selects"
      lede="Labels, help and errors are wired to the control by Base UI Field (aria-describedby, aria-invalid)."
    >
      <Matrix
        caption="Field controls by state"
        top
        states={FIELD_STATES}
        rows={(["input", "textarea", "select"] as const).map((kind) => ({
          label: kind === "input" ? "Input" : kind === "textarea" ? "Textarea" : "Select",
          cells: FIELD_STATES.map((s) => <FieldCell key={s} state={s} kind={kind} />),
        }))}
      />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Request a showing</CardTitle>
          <CardDescription>A live form: type, tab and pick an agent.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel>Full name</FieldLabel>
            <Input placeholder="Maya Chen" autoComplete="name" />
          </Field>
          <Field>
            <FieldLabel>Email</FieldLabel>
            <Input type="email" placeholder="you@example.com" autoComplete="email" />
            <FieldDescription>Only used for this booking.</FieldDescription>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel>Agent</FieldLabel>
            <Select
              value={agent}
              onValueChange={(v) => setAgent(String(v))}
              items={Object.fromEntries(AGENTS.map((a) => [a.key, a.name]))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AGENTS.map((a) => (
                  <SelectItem key={a.key} value={a.key}>
                    {a.name} · {a.roleTitle}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel>Anything we should know?</FieldLabel>
            <Textarea placeholder="Parking, access, timing…" />
          </Field>
        </CardContent>
        <CardFooter>
          <Button variant="ghost">Clear</Button>
          <Button>Send request</Button>
        </CardFooter>
      </Card>
    </Block>
  );
}

const CHOICE_STATES = ["Default", "Hover", "Focus", "Disabled", "Invalid"] as const;

function ChoiceCell({
  state,
  kind,
  on,
}: {
  state: (typeof CHOICE_STATES)[number];
  kind: "checkbox" | "indeterminate" | "radio" | "switch";
  on: boolean;
}) {
  const force = state === "Hover" ? "hover" : state === "Focus" ? "focus" : undefined;
  const label = `${kind} ${on ? "on" : "off"} (${state.toLowerCase()})`;
  const common = { "aria-label": label, "data-force-state": force, disabled: state === "Disabled" };
  const control =
    kind === "checkbox" ? (
      <Checkbox {...common} defaultChecked={on} />
    ) : kind === "indeterminate" ? (
      <Checkbox {...common} indeterminate />
    ) : kind === "switch" ? (
      <Switch {...common} defaultChecked={on} />
    ) : (
      <RadioGroup
        aria-label={label}
        defaultValue={on ? "a" : undefined}
        disabled={state === "Disabled"}
      >
        <Radio value="a" aria-label={label} data-force-state={force} />
      </RadioGroup>
    );
  return state === "Invalid" ? <Field invalid>{control}</Field> : control;
}

export function ChoicesSection() {
  const rows = [
    { label: "Checkbox", kind: "checkbox", on: false },
    { label: "Checkbox, checked", kind: "checkbox", on: true },
    { label: "Checkbox, mixed", kind: "indeterminate", on: true },
    { label: "Radio", kind: "radio", on: false },
    { label: "Radio, selected", kind: "radio", on: true },
    { label: "Switch", kind: "switch", on: false },
    { label: "Switch, on", kind: "switch", on: true },
  ] as const;
  return (
    <Block
      id="choices"
      eyebrow="Choices"
      title="Checkbox, radio and switch"
      lede="18 px marks with 24 px hit areas (44 px on touch). Checked states use the primary gloss; the switch knob springs."
    >
      <Matrix
        caption="Choice controls by state"
        states={CHOICE_STATES}
        rows={rows.map((r) => ({
          label: r.label,
          cells: CHOICE_STATES.map((s) => <ChoiceCell key={s} state={s} kind={r.kind} on={r.on} />),
        }))}
      />
      <div className="grid gap-6 sm:grid-cols-3">
        <fieldset className="grid gap-3">
          <legend className="mb-2 font-[600] text-ui">Notify me</legend>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's checkbox is the label's control. */}
          <label className="flex items-center gap-2.5 text-ui">
            <Checkbox defaultChecked /> New listings
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
          <label className="flex items-center gap-2.5 text-ui">
            <Checkbox /> Price changes
          </label>
        </fieldset>
        <RadioGroup aria-label="Looking to" defaultValue="buy">
          {(["buy", "rent", "either"] as const).map((v) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's radio is the label's control.
            <label key={v} className="flex items-center gap-2.5 text-ui capitalize">
              <Radio value={v} /> {v}
            </label>
          ))}
        </RadioGroup>
        <div className="grid content-start gap-3">
          {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's switch is the label's control. */}
          <label className="flex items-center justify-between gap-3 text-ui">
            Email confirmations <Switch defaultChecked />
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
          <label className="flex items-center justify-between gap-3 text-ui">
            SMS reminders <Switch />
          </label>
        </div>
      </div>
    </Block>
  );
}

export function NavigationSection() {
  const [view, setView] = useState<"board" | "table" | "calendar">("board");
  const [range, setRange] = useState<"day" | "week" | "month">("week");
  return (
    <Block
      id="navigation"
      eyebrow="Navigation"
      title="Spotlight tabs and the sliding glass switcher"
      lede="Arrow keys move both. The beam and the lens spring to the chosen item (465 ms, 0.7% overshoot) and mirror in RTL."
    >
      <Tabs defaultValue="overview">
        <TabsList aria-label="Lead details">
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="qualification">Qualification</TabsTab>
          <TabsTab value="transcript">Transcript</TabsTab>
          <TabsTab value="booking" disabled>
            Booking
          </TabsTab>
        </TabsList>
        <TabsPanel value="overview" className="text-muted-foreground text-ui">
          Buyer, 3 bedrooms, Decatur or Virginia-Highland, budget up to $650,000.
        </TabsPanel>
        <TabsPanel value="qualification" className="text-muted-foreground text-ui">
          Pre-approved; looking to buy within 45 days.
        </TabsPanel>
        <TabsPanel value="transcript" className="text-muted-foreground text-ui">
          5 messages · Replay
        </TabsPanel>
      </Tabs>
      <div className="flex flex-wrap items-center gap-4">
        <Segmented
          label="Pipeline view"
          value={view}
          onValueChange={setView}
          options={[
            { value: "board", label: "Board" },
            { value: "table", label: "Table" },
            { value: "calendar", label: "Calendar" },
          ]}
        />
        <Segmented
          label="Range"
          size="sm"
          value={range}
          onValueChange={setRange}
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
          ]}
        />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setView(view === "calendar" ? "board" : "calendar")}
        >
          Sync from code
        </Button>
        <span className="text-caption text-muted-foreground">
          Programmatic changes move the lens without firing <code>onValueChange</code>.
        </span>
      </div>
    </Block>
  );
}

function ToastButtons() {
  const toast = useToast();
  return (
    <>
      <Button variant="smoked" onClick={() => toast.add({ title: "Link copied", timeout: 3600 })}>
        Toast
      </Button>
      <Button
        variant="smoked"
        onClick={() =>
          toast.add({
            title: "Showing booked",
            description: "Tue 10:30 with Maya Chen.",
            type: "success",
            actionProps: { children: "Undo", onClick: noop },
          })
        }
      >
        Success toast
      </Button>
      <Button
        variant="smoked"
        onClick={() =>
          toast.add({
            title: "That slot was just taken",
            description: "Pick another time.",
            type: "error",
            priority: "high",
          })
        }
      >
        Error toast
      </Button>
    </>
  );
}

function SheetDemo({ side, label }: { side: SheetSide; label: string }) {
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="smoked" />}>{label}</SheetTrigger>
      <SheetContent side={side}>
        <SheetHeader>
          <SheetTitle>Appearance</SheetTitle>
          <SheetDescription>Mode, surfaces and motion for this device.</SheetDescription>
        </SheetHeader>
        <div className="grid gap-4">
          <div className="flex items-center justify-between gap-3 text-ui">
            Dark mode <ThemeSwitch />
          </div>
          <Separator />
          {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's switch is the label's control. */}
          <label className="flex items-center justify-between gap-3 text-ui">
            Solid surfaces <Switch />
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
          <label className="flex items-center justify-between gap-3 text-ui">
            Reduce motion <Switch />
          </label>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function OverlaysSection() {
  const [sort, setSort] = useState("newest");
  const [showReplay, setShowReplay] = useState(true);
  return (
    <Block
      id="overlays"
      eyebrow="Overlays"
      title="Dialog, sheet, popover, menu, tooltip and toast"
      lede="All live. Esc closes; focus returns to the trigger. They portal into the workspace scope's host, so they keep its brand and direction."
    >
      <div className="flex flex-wrap items-center gap-3">
        <Dialog>
          <DialogTrigger render={<Button variant="smoked" />}>Dialog</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Book this showing?</DialogTitle>
              <DialogDescription>
                Tue 10:30 at 14 Maple St with Maya Chen. We'll email the confirmation.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel>Note for the agent</FieldLabel>
              <Input placeholder="Optional" />
            </Field>
            <DialogFooter>
              <DialogClose render={<Button variant="ghost" />}>Not now</DialogClose>
              <DialogClose render={<Button glow />}>Book showing</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <SheetDemo side="end" label="Sheet (end)" />
        <SheetDemo side="start" label="Sheet (start)" />
        <SheetDemo side="bottom" label="Sheet (bottom)" />
        <Popover>
          <PopoverTrigger render={<Button variant="smoked" />}>Popover</PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>Showing details</PopoverTitle>
            <PopoverDescription>Tue 10:30 · 14 Maple St · 45 minutes.</PopoverDescription>
            <div className="flex gap-2 pt-1">
              <Button size="sm" variant="smoked">
                Copy address
              </Button>
              <Button size="sm" variant="ghost">
                Directions
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        <Menu>
          <MenuTrigger render={<Button variant="smoked" />}>Menu</MenuTrigger>
          <MenuContent>
            <MenuGroup>
              <MenuGroupLabel>Lead</MenuGroupLabel>
              <MenuItem>
                Open lead <MenuShortcut>↵</MenuShortcut>
              </MenuItem>
              <MenuItem>
                Reschedule <MenuShortcut>R</MenuShortcut>
              </MenuItem>
              <MenuCheckboxItem checked={showReplay} onCheckedChange={setShowReplay}>
                Show Replay turns
              </MenuCheckboxItem>
            </MenuGroup>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Sort by</MenuGroupLabel>
              <MenuRadioGroup value={sort} onValueChange={setSort}>
                <MenuRadioItem value="newest">Newest</MenuRadioItem>
                <MenuRadioItem value="budget">Budget</MenuRadioItem>
              </MenuRadioGroup>
            </MenuGroup>
            <MenuSeparator />
            <MenuItem tone="danger">Archive lead</MenuItem>
          </MenuContent>
        </Menu>
        <Tooltip>
          <TooltipTrigger render={<IconButton label="About approvals" variant="smoked" />}>
            <Info aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>Bookings always wait for your approval.</TooltipContent>
        </Tooltip>
        <ToastButtons />
      </div>
    </Block>
  );
}

export function IdentitySection() {
  return (
    <Block
      id="identity"
      eyebrow="Identity"
      title="Monogram avatars, logos and keys"
      lede="Monograms come from the brand's scales (step 9 with its contrast label), so they re-theme with the workspace."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your agents</CardTitle>
            <CardDescription>Names from the vertical's config.</CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            {AGENTS.map((a) => (
              <div key={a.key} className="flex items-center gap-3">
                <Avatar name={a.name} />
                <div className="grid">
                  <span className="font-[580] text-ui">{a.name}</span>
                  <span className="text-caption text-muted-foreground">{a.roleTitle}</span>
                </div>
                <StatusBadge tone="demo" className="ms-auto">
                  Demo
                </StatusBadge>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1">
              {AGENTS.map((a) => (
                <Avatar key={a.key} name={a.name} size="sm" />
              ))}
              {AGENTS.map((a) => (
                <Avatar key={a.key} name={a.name} size="lg" label={a.name} />
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Logo and keys</CardTitle>
            <CardDescription>
              Mark, lockup and tile from brand config; keyboard hints.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-4">
            <div className="flex flex-wrap items-center gap-5">
              <Logo brand={AGENCY_LOGO} variant="mark" size={28} />
              <Logo brand={AGENCY_LOGO} size={26} />
              <Logo brand={AGENCY_LOGO} variant="tile" size={32} />
              <Logo brand={AGENCY_LOGO} variant="tile" size={16} />
            </div>
            <Separator />
            <div className="flex flex-wrap items-center gap-4 text-muted-foreground text-small">
              <span className="flex items-center gap-2">
                Search{" "}
                <KbdGroup>
                  <Kbd>Ctrl</Kbd>
                  <Kbd>K</Kbd>
                </KbdGroup>
              </span>
              <span className="flex items-center gap-2">
                Assistant{" "}
                <KbdGroup>
                  <Kbd>⌘</Kbd>
                  <Kbd>J</Kbd>
                </KbdGroup>
              </span>
              <span className="flex items-center gap-2">
                Close <Kbd>Esc</Kbd>
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </Block>
  );
}

export function SurfacesSection() {
  return (
    <Block
      id="surfaces"
      eyebrow="Surfaces"
      title="Cards, skeletons and separators"
      lede="Skeletons shimmer over 1.6 s and hold still with reduced motion."
    >
      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Corner condo, Midtown</CardTitle>
            <CardDescription>2 bd · 2 ba · 1,180 sq ft</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="kpi">$489,000</p>
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="success">Showing booked</StatusBadge>
              <StatusBadge tone="demo">Demo</StatusBadge>
            </div>
          </CardContent>
          <CardFooter>
            <Button variant="ghost" size="sm">
              Details
            </Button>
            <Button variant="smoked" size="sm">
              Schedule
            </Button>
          </CardFooter>
        </Card>
        <Card aria-busy="true">
          <span className="sr-only">Loading listing</span>
          <Skeleton className="h-28 w-full rounded-[calc(var(--r-surface)-6px)]" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-20 rounded-capsule" />
            <Skeleton className="h-6 w-14 rounded-capsule" />
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>This week</CardTitle>
            <CardDescription>Separators group without boxes.</CardDescription>
          </CardHeader>
          <CardContent className="gap-0">
            {[
              ["Showings", "12"],
              ["New buyers", "7"],
              ["Offers", "2"],
            ].map(([k, v], i) => (
              <div key={k}>
                {i > 0 ? <Separator /> : null}
                <div className="flex items-center justify-between py-2.5 text-ui">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="font-[620] tabular-nums">{v}</span>
                </div>
              </div>
            ))}
            <p className="pt-2 text-caption text-muted-foreground">Sample figures (Demo).</p>
          </CardContent>
        </Card>
      </div>
    </Block>
  );
}

export function BrandScopesSection({ workspaceKey }: { workspaceKey: string }) {
  const workspace = scopeByKey(workspaceKey);
  return (
    <Block
      id="scopes"
      eyebrow="Brand layers"
      title="Agency chrome and a client workspace, side by side"
      lede="The same components in two scopes. Open the popovers: each renders in its own scope's portal host."
    >
      <div className="grid gap-6 md:grid-cols-2">
        {[
          { key: "agency", label: "Agency (page scope)" },
          { key: workspace.key, label: `${workspace.label} (nested scope)` },
        ].map((s) => (
          <BrandScope key={s.key} preset={s.key} className="card grid gap-4 bg-canvas p-5">
            <p className="eyebrow text-link">{s.label}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button>Book a showing</Button>
              <Button variant="smoked">Smoked</Button>
              <Popover>
                <PopoverTrigger render={<Button variant="ghost" />}>Popover</PopoverTrigger>
                <PopoverContent>
                  <PopoverTitle>{s.label}</PopoverTitle>
                  <PopoverDescription>Portalled into this scope's host.</PopoverDescription>
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={AGENTS[0]?.name ?? "Agent"} />
              <StatusBadge tone="live">Live</StatusBadge>
              <Switch defaultChecked aria-label={`${s.label} switch`} />
              <Checkbox defaultChecked aria-label={`${s.label} checkbox`} />
            </div>
          </BrandScope>
        ))}
      </div>
    </Block>
  );
}
