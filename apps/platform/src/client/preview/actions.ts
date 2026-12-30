/** What state pages do like a person would: find, press and type (ADR-0023). */

export const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/**
 * The element, once it's there. It throws when the element doesn't come: the state then isn't the
 * one its title promises, so the page must fail and never count as ready.
 */
export async function waitFor(selector: string, timeout = 6000): Promise<HTMLElement> {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    const found = document.querySelector<HTMLElement>(selector);
    if (found) return found;
    await frame();
  }
  throw new Error(`Preview: ${selector} didn't appear.`);
}

/** Clicks the visible button or option with this name. */
export async function press(name: RegExp, timeout = 6000): Promise<void> {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    const found = [...document.querySelectorAll<HTMLElement>('button, [role="radio"]')].find(
      (el) =>
        name.test(el.getAttribute("aria-label") ?? el.textContent ?? "") && el.checkVisibility(),
    );
    if (found) {
      found.click();
      return;
    }
    await frame();
  }
  throw new Error(`Preview: no button called ${name}.`);
}

/** Waits until this text can be seen: what a state is about has to be in its picture. */
export async function see(text: RegExp, timeout = 6000): Promise<void> {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    const found = [...document.querySelectorAll<HTMLElement>("p, span, strong")].some(
      (el) => el.childElementCount === 0 && text.test(el.textContent ?? "") && el.checkVisibility(),
    );
    if (found) return;
    await frame();
  }
  throw new Error(`Preview: ${text} isn't on the page.`);
}

/** Holds a delete's button through to the end: the confirm step that a tap opens. */
export async function confirmHold(within = ""): Promise<void> {
  (await waitFor(`${within} [data-slot="hold-to-confirm"]`.trim())).click();
  const group = await waitFor('[data-slot="hold-confirm"]');
  [...group.querySelectorAll("button")].at(-1)?.click();
}

/**
 * After a confirmed delete: the focus has moved on to the page. A state that then sends the delete at
 * once must wait for it, as the app sends seconds later, after the Undo. On a phone, moving the focus
 * scrolls the page only if the closing sheet no longer holds it, so the page goes back to its top.
 */
export async function focusMovedOn(): Promise<void> {
  await waitFor("main :focus");
  scrollTo({ top: 0, behavior: "instant" });
}

/**
 * Saves, lets it fail, then someone else's change arrives (1.14a). The editor's line must then say
 * both, with Reload: if the failure hides the change, the page never counts as ready.
 */
export async function failThenChange(change: () => Promise<unknown>): Promise<void> {
  const line = '[data-slot="message-line"] [role="alert"]';
  (await waitFor('[data-slot="editor-save"]')).click();
  await waitFor(`${line}:not(:empty)`);
  await change();
  await waitFor(`${line} button`);
}

/** Types into a field. React reads a value set behind its back only with the native setter. */
export function typeInto(field: HTMLElement, text: string): void {
  if (!(field instanceof HTMLInputElement)) throw new Error("Preview: not a text field.");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
  field.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }),
  );
}
