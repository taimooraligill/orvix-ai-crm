# ADR-0018: Chat widget: one widget in two hosts, display parts in `packages/ui`, an AI-SDK-shaped view model with an in-house stream reader, direct slot-to-approval booking, accessible streaming, and a split delivery

- **Status:** Accepted (owner, 2026-12-09: D1–D8 and U1–U7 of the step 1.8 plan, with two owner notes). To verify in 1.8a (display components and states) and 1.8b (hosts, logic, bundle).
- **Date:** 2026-12-09
- **Plan step:** 1.8a, 1.8b (later: 3.5 the chat stream, 3.6 the `useChat` decision, 3.8 Turnstile, 3.9 replay, 4.4 `widget.js`)

## Context
- **What 1.8 must show.** PLAN 1.8 lists 13 widget states (idle, streaming, citations, property cards, slot picker, approval card, booked, `SLOT_TAKEN` alternatives, replay banner, rate-limited, Turnstile, error, offline), each reachable at `/__preview/chat/<state>`. The approval progress ring was deferred from 1.5b to this step (design-system §11 "Stateful controls").
- **Two hosts.** The landing's hero slot `#assistant-slot` (prerendered and hydrated, CLS 0, a nested Cairnfield Realty `BrandScope`; ADR-0017 "Revision 1.7") and the workspace's paired assistant drawer (384 px, ⌘/Ctrl+J, Alt+J on Windows and Linux; sheets below 1280 px; ADR-0017 §4 and §6), which 1.6 left as a placeholder.
- **Gate G1:** no backend wiring before the Phase 1 sign-off. The chat API arrives in 3.5; until then only dev and `ORVIX_PREVIEW=1` builds answer `/api/chat`, through MSW (ADR-0015, ADR-0017 §7). Production has no `/api/chat` route.
- **Contracts (ADR-0014).** The chat response is the AI SDK UI message stream; `chat.ts` types its metadata and the `data-citations` / `data-notice` parts, and `tools.ts` the tool outputs (`SearchCatalogOutput`, `CheckAvailabilityOutput`, `BookAppointmentOutput` …). U2 keeps Zod out of landing and widget code (`import type` plus `/values`). D1: one booking service with a chat entry point (`book_appointment` after the approval click) and a REST twin (`POST /api/bookings`). D3: an approval card shows only a server-produced `SlotOffer` and a listing from a server search result.
- **Honesty (ADR-0006, ADR-0015 U7).** Canned output is labelled "Replay"; every mock reply is `mode: "replay"`.
- **Budgets.** Landing JS (the entry plus the `/` chunk) 142.04 KiB of 250 KiB gzip after 1.7; Lighthouse ≥ 95 in 1.15.
- **Facts checked 2026-12-09:**
  - Streaming text in a live region makes screen readers announce every mutation; the advice is to announce completed messages (or start, completion and errors) through a polite status region, use `role="alert"` only for real errors, keep focus stable, and treat `aria-busy` as a hint only, since support varies ([Smashing, 2026-11](https://smashingmagazine.com/2026/11/making-immersive-llm-chat-experiences-more-accessible/); [MUI X Chat accessibility](https://mui.com/x/react-chat/accessibility/); [cancel and retry states](https://dev.to/babycat/streaming-chat-needs-cancel-and-retry-states-not-just-a-spinner-3d87)).
  - AI SDK tool parts carry `approval-requested`, `approval-responded` and `output-denied` states next to `input-*` and `output-*`; manual approvals are answered with `addToolApprovalResponse({ id, approved })` ([tool approvals](https://ai-sdk.dev/docs/agents/tool-approvals); [chatbot with tool calling](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-with-tool-calling)).
  - `pnpm view` (2026-12-09): `ai` 7.1.3 (peer `zod ^3.25.76 || ^4.1.8`; depends on `@ai-sdk/gateway`) and `@ai-sdk/react` 4.0.198 (depends on `ai`, `swr`, `throttleit`, `@ai-sdk/mcp`), both modified 2026-12-09, so inside the 2-day `minimumReleaseAge` window.
  - Turnstile sizes: normal 300×65, flexible 100% (minimum 300) × 65, compact 150×140; `appearance: "interaction-only"` shows the widget only when a visitor must interact ([widget configurations](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/)).
  - `field-sizing: content` became Baseline in June 2026, with Firefox 152 ([web.dev Baseline digest, June 2026](https://web.dev/blog/baseline-digest-jun-2026)).
  - iOS Safari still doesn't support `interactive-widget=resizes-content` ([caniuse](https://caniuse.com/mdn-html_elements_meta_name_viewport_interactive-widget_resizes-content); [WebKit bug 259770](https://bugs.webkit.org/show_bug.cgi?id=259770), still NEW); Chrome on Android honours it.
  - Streamdown completes unterminated Markdown while streaming but ships Shiki highlighting and plugins ([Streamdown docs](https://streamdown.ai/docs); [LogRocket comparison](https://blog.logrocket.com/react-markdown-alternatives-benchmarking-3-streaming-renderers/)).

## Decision
1. **D1: package split.** Display components live in `packages/ui/src/chat/`: router-agnostic, driven by props, contracts as types only (PLAN C2 puts chat, booking and property cards in `ui`; ADR-0016 U8 allows `ui → contracts`). The logic (stream reader, conversation state machine, formatting from the vertical's card spec, host wiring) lives in `apps/platform/src/client/chat/`.
2. **D2: data layer.** The widget renders a **view model shaped like AI SDK 7 `UIMessage` parts** (`text`, `tool-<name>` with the SDK's state names, `data-citations`, `data-notice`, plus message metadata), so 3.6 can map `useChat` onto it with a thin adapter. 1.8b reads the UI message stream with a **small in-house reader** against MSW. **No `ai` or `@ai-sdk/react` in 1.8:** both were inside the 2-day window, `ai` peers Zod (U2 keeps Zod out of widget code; whether its chunk validation reaches the client is checked in 3.6), and `@ai-sdk/react` adds `swr` and `@ai-sdk/mcp`. **3.6 decides** between `useChat` and keeping the reader, with measured bundle sizes.
3. **D3: direct slot-to-approval booking (option A).** Picking a time in the slot picker (offers from a `check_availability` output) opens the **approval card at once**, client-side: the server-verified `SlotOffer`, the listing from a `search_catalog` result with the same handle, and contact fields. The approval click books through the REST twin `POST /api/bookings` (client idempotency key; ADR-0014 D1), so no LLM call runs between the pick and the booking. When the model itself calls `book_appointment`, its `approval-requested` part renders the **same card** with the details read-only and is answered with `{ kind: "approval", approvalId, approved }`. In both paths the card resolves the slot token against the offers the server sent in this conversation, and a listing handle against its search results; with no match, Approve is disabled and the card says why.
4. **D4: production before the chat API.** A build-time constant enables the composer in dev and `ORVIX_PREVIEW=1` builds (MSW) and disables it in production until 3.6 flips it. Production keeps 1.7's sample conversations without a composer, so a deploy during Phase 2 can't show a composer that fails.
5. **D5: the hero frame.** The slot keeps its position and gets a **fixed height per breakpoint**: the log scrolls inside it (`overscroll-behavior: contain`), the composer sits under the transcript, and "Back to samples" returns from the visitor's own conversation to the sample switcher. Prerender and client use the same CSS, so hydration, the first send and streaming can't shift the page. This is a visible change to the signed-off 1.7 hero.
6. **D6: Unsplash at the gate.** Preview builds answer `https://images.unsplash.com/*` through a preview-only MSW handler from a local cache in `/tmp` (a URL → file manifest copied into the review build), so both the scripted checker and the owner's live review make **0 external requests**. Without a cache (plain dev), requests pass through. 1.14 reuses the cache.
7. **D7: Undo.** A confirmed booking offers **Undo for 10 seconds** (REST `POST /api/bookings/:id/cancel`; the click is the approval). The workspace also shows a toast; the landing shows none.
8. **D8: delivery in two parts.**
   - **1.8a:** the display components in `packages/ui/src/chat/` with browser tests, a state registry (`/__preview/chat/<state>`, 19 deterministic states, both hosts), the D6 image cache, the approval ring. Its own gate, commit and push.
   - **1.8b:** both hosts (hero slot and drawer), the stream reader and state machine, the MSW scripted agent, D4, U4's viewport change and U6's bundle checks. Its own gate, commit and push.
9. **States (19).** PLAN's 13, plus thinking, stopped, approval-busy, declined, replay-budget and turn-limit. One registry drives the preview pages and the gate checker, and later the 1.13 gallery and the 1.14 matrix (design-system §15).
10. **U1: accessible streaming.** Message text never sits inside a live region. The streaming message carries `aria-busy="true"`; a visually hidden polite `role="status"` region announces each **completed** message once (the text, then short tool summaries such as "3 listings found"); `role="alert"` only for blocking errors (failed answer, offline). Focus never moves when a message arrives; after Approve it moves to the confirmation, only if it was inside the card.
11. **U2: Stop and Retry.** Stop replaces Send while an answer streams; a stopped answer keeps its partial text, marked "Stopped". Retry resends after an error or going offline, and the draft is kept.
12. **U3: safe Markdown subset, in-house.** Paragraphs, bulleted and numbered lists, bold and italic, and `[[cN]]` citation chips. No links, images, HTML, headings or code rendering (prompt-injection defence: retrieved text could carry links). An unclosed marker stays plain text until it closes; a trailing partial citation marker is hidden while streaming.
13. **U4: mobile keyboard and composer.** The composer grows with `field-sizing: content` (fixed rows where unsupported). In 1.8b the viewport meta gains `interactive-widget=resizes-content` (Android Chrome), with a VisualViewport fallback for iOS Safari; the owner asked for a check that `/` and `/app/*` show no layout side effects.
14. **U5: Turnstile space.** The human-check state reserves the documented 300×65 `flexible` box (planned `appearance: "interaction-only"` in 3.8), so a challenge never shifts the layout. 1.8 loads no Cloudflare script; the box shows our own status.
15. **U6: bundle checks (1.8b).** `check:bundle` fails if the chat chunk or Zod reaches the landing's first load, and it reports the chat chunk's size.
16. **U7: realtime.** A mock booking emits `booking.created` (already done by the store's REST route), so 1.9's board can animate the card's move.
17. **Visual rules.** The widget never glows (the hero's "Open the demo" stays the landing's one glowing action; the booked medallion is a success state). The approval ring and the medallion follow design-system §11; under reduced motion the ring stops turning and the medallion appears without the pop.
18. **Owner notes (2026-12-09).** (1) 1.8a includes a deterministic check that a missing photo (the 1.4b fallback) renders the brand-tinted placeholder of the same size and keeps its alt text and credit. (2) For U4, 1.8b verifies no layout side effects on `/` and `/app/*`.

## Alternatives considered
| Option | Why not |
|---|---|
| `useChat` from `@ai-sdk/react` now, against MSW | Inside the 2-day window; brings `ai` (Zod peer), `swr` and `@ai-sdk/mcp` into the widget chunk against ADR-0014 U2; 3.6 decides with measurements |
| Display-only components in 1.8, no stream reading until 3.6 | The streaming, Stop and announcement behaviour couldn't be proven before the visuals are signed off |
| Slot pick sent to the model as a chat message (D3 option B) | Two or three more LLM calls per booking (asking for contact details, then the tool call) against free-tier quotas; slower feedback |
| A composer in production that answers with an error until 3.6 | A Phase 2 deploy would show a broken-looking widget on the landing page |
| The hero slot growing with the conversation | Moves the page and breaks CLS 0 |
| Hotlinking Unsplash during the review | The owner asked for zero external requests; 1.14 needs a local cache anyway |
| Streamdown or `react-markdown` | Bundle weight (Shiki, plugins) and link rendering we don't want (injection defence) |
| `role="log"` with live announcements of the streaming text | Screen readers announce every token; announcing completed messages is the recommended pattern |
| One commit for all of 1.8 | Too large to review in one gate; the owner sees the visuals before the logic is built |

## Consequences
- **Positive:**
  - One widget and one visual language in both hosts; 3.6 swaps the data source, not the UI.
  - Bookings from the picker cost no LLM requests, and the approval card can never show text from the model as the slot.
  - Screen-reader users hear each answer once, never token by token.
  - Landing first-load JS grows only by the hero's static part; the chat logic loads on intent.
  - Every state has a deterministic page for 1.13 and 1.14.
- **Negative:**
  - An in-house stream reader and Markdown subset to maintain (unless 3.6 adopts `useChat`).
  - Two booking paths share one card (editable or read-only details).
  - The conversation must learn about REST bookings in Phase 3: 3.5 appends a booking note to the stored history, so the model knows a showing was booked or undone.
  - The hero frame's fixed height means long conversations scroll inside the slot.
  - The D6 cache is a manual `/tmp` step for each review build.
- **To verify:** see Verification.

## Verification
- **1.8a:** `pnpm verify` (`packages/ui` chat browser tests: axe 0 serious or critical in presets × modes, keyboard, the announcement count while streaming, citation chips flush with punctuation, the photo fallback keeping alt text and credit, the approval card disabled without a verified slot, rings, targets, reduced motion, RTL), `pnpm check:bundle` (production unchanged), `white-label:validate` real estate and agency, `fixtures:validate`, negative probes, and the scripted checker over all 19 states × both hosts × 390/1440 (768/1920 spot checks) × light/dark, RTL and reduced motion; then the owner's sign-off on `127.0.0.1:4519`.
- **1.8b:** to be recorded.
