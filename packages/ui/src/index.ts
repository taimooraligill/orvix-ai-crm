/**
 * @orvix-ai-crm/ui: theme CSS from generated tokens, the appearance runtime and head script, font
 * facts (1.5a); shadcn/Base UI primitives and the craft layer (1.5b). Styles: `./styles/*.css`.
 */
export const PACKAGE_NAME = "@orvix-ai-crm/ui";

export {
  applyAppearance,
  readAppearance,
  resolvedMode,
  setAppearance,
  startAppearance,
  subscribeAppearance,
} from "./appearance/appearance";
export { APPEARANCE_SCRIPT, APPEARANCE_SCRIPT_CSP_HASH } from "./appearance/head-script";
export {
  APPEARANCE_DEFAULTS,
  APPEARANCE_NAMES,
  APPEARANCE_OPTIONS,
  APPEARANCE_STORAGE_KEY,
  type Appearance,
  type AppearanceName,
  appearanceAttributes,
  parseAppearance,
  type ResolvedMode,
  resolveMode,
} from "./appearance/preferences";
// Chat widget display parts (1.8a, 1.8b; ADR-0018 D1): props only, contracts as types. `frame` and
// `composer` are light (the landing's first load); everything else loads with the chat (U6).
export {
  ApprovalCard,
  type ApprovalCardProps,
  CheckMedallion,
  ProgressRing,
} from "./chat/approval-card";
export { CitationChip, type CitationContext, RichBlocks, SourcesLine } from "./chat/citations";
export { Composer, type ComposerHandle, type ComposerProps } from "./chat/composer";
export { ChatFrame, type ChatFrameProps, NewConversationButton } from "./chat/frame";
export {
  AnswerErrorNotice,
  type ComposerNotice,
  ComposerNoticeView,
  noticeReason,
  ReplayBudgetBanner,
  TurnstileNotice,
} from "./chat/notices";
export {
  ChatLog,
  type ChatLogProps,
  ChatNotice,
  ChatPanel,
  type ChatPanelProps,
  visitorTurns,
} from "./chat/panel";
export { PropertyCard, PropertyCards } from "./chat/property-cards";
export {
  type Block,
  citationOrder,
  type Inline,
  parseInline,
  parseRichText,
  plainText,
} from "./chat/rich-text";
export { groupSlotsByDay, SlotPicker, type SlotPickerProps, timeOfSlot } from "./chat/slot-picker";
export { ChatThread, type ChatThreadProps, Suggestions } from "./chat/thread";
export { type TranscriptEntry, TranscriptLog, type TranscriptLogProps } from "./chat/transcript";
export type {
  BookAppointmentToolPart,
  BookingFlow,
  CardFormatter,
  ChatMessage,
  ChatPart,
  ChatStatus,
  ChatTerms,
  CheckAvailabilityToolPart,
  CitationsDataPart,
  ContactDraft,
  NoticeDataPart,
  PropertyCardView,
  SearchCatalogToolPart,
  SearchKnowledgeToolPart,
  TextPart,
  ToolPartState,
} from "./chat/types";
export {
  type ApprovalProblem,
  defaultListingId,
  offeredSlots,
  searchedListings,
  type VerifiedApproval,
  verifyApproval,
} from "./chat/verify";
// Primitives and craft layer (1.5b; ADR-0016). Base UI underneath, styled to the tokens.
export { AmbientLight, type AmbientLightProps } from "./components/ambient-light";
export { Avatar, type AvatarProps } from "./components/avatar";
export {
  Button,
  type ButtonProps,
  type ButtonVariant,
  buttonVariants,
  IconButton,
  type IconButtonProps,
} from "./components/button";
export {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./components/card";
export { Checkbox } from "./components/checkbox";
// Shell (1.6; ADR-0017): router-agnostic; links come in through `render`.
export {
  type CommandEntry,
  CommandMenu,
  type CommandMenuProps,
  type CommandRecordGroup,
  commandMatches,
  groupCommands,
} from "./components/command";
export { DemoNotice } from "./components/demo-notice";
export {
  Dialog,
  DialogClose,
  DialogContent,
  type DialogContentProps,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./components/dialog";
export { Dock, DockItem, type DockItemProps, DockList } from "./components/dock";
export {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Textarea,
  type TextareaProps,
} from "./components/field";
export { HoldToConfirm, type HoldToConfirmProps } from "./components/hold-to-confirm";
export { Kbd, KbdGroup } from "./components/kbd";
export { ListingCover, PhotoCredit } from "./components/listing-cover";
export { Logo, type LogoBrand, type LogoProps } from "./components/logo";
export {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  type MenuItemProps,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "./components/menu";
export { PageHeader, type PageHeaderProps } from "./components/page-header";
export {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "./components/popover";
export { Radio, RadioGroup } from "./components/radio";
export {
  Rail,
  RailItem,
  type RailItemProps,
  type RailProps,
  RailSection,
} from "./components/rail";
export {
  Segmented,
  type SegmentedOption,
  type SegmentedProps,
} from "./components/segmented";
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./components/select";
export { Separator } from "./components/separator";
export {
  Sheet,
  SheetClose,
  SheetContent,
  type SheetContentProps,
  SheetDescription,
  SheetHeader,
  type SheetSide,
  SheetTitle,
  SheetTrigger,
} from "./components/sheet";
export { SidePanel, type SidePanelProps } from "./components/side-panel";
export { Skeleton } from "./components/skeleton";
export { SkipLink, type SkipLinkProps } from "./components/skip-link";
export { LiveDot, StatusBadge, type StatusBadgeProps, type StatusTone } from "./components/status";
export { Stepper, type StepperProps } from "./components/stepper";
export { Switch } from "./components/switch";
export {
  type SortDirection,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  type TableHeadProps,
  TableRow,
} from "./components/table";
export { Tabs, TabsList, TabsPanel, TabsTab } from "./components/tabs";
export { ThemeSwitch, type ThemeSwitchProps } from "./components/theme-switch";
export { TimePicker, type TimePickerProps } from "./components/time-picker";
export {
  createToastManager,
  TOAST_TIMEOUT_MS,
  Toaster,
  ToastProvider,
  useToast,
} from "./components/toast";
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./components/tooltip";
export {
  UploadCapsule,
  type UploadCapsuleProps,
  type UploadPhase,
} from "./components/upload-capsule";
export {
  FALLBACK_REFERENCE,
  type FallbackOverrides,
  FONT_LICENSES,
  FONT_PACKAGES,
  FONT_STACKS,
  type FontMetrics,
  fallbackOverrides,
  PRELOAD_FONT_STEMS,
} from "./fonts/fonts";
export { cn } from "./lib/cn";
export { GLOW_LIMIT, glowCounts, glowViewOf, glowViolations } from "./lib/glow";
export { initials, type MonogramTone, monogramTone } from "./lib/monogram";
// Pipeline (1.9a; ADR-0019): the board (dnd-kit stays inside it), card shell, Move menu, table.
export { prefersReducedMotion, springEasing } from "./lib/motion";
export { BrandScope, type BrandScopeProps, usePortalContainer } from "./lib/scope";
export { matchTimes, type TimeOption } from "./lib/time-match";
export {
  Board,
  type BoardColumnView,
  type BoardProps,
  type BoardText,
} from "./pipeline/board";
export { BoardCard, type BoardCardProps } from "./pipeline/card";
export { MoveMenu, type MoveMenuProps } from "./pipeline/move-menu";
export {
  HEADING_TOKENS,
  type HeadingStyle,
  scopeCss,
  statusCss,
  type ThemeScope,
  themeCss,
} from "./theme/theme-css";
