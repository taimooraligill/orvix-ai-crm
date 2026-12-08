import { type Appearance, readAppearance, subscribeAppearance } from "@orvix-ai-crm/ui";
import { type RefObject, useEffect, useLayoutEffect, useState } from "react";

export function useAppearance(): Appearance {
  const [appearance, setAppearance] = useState(readAppearance);
  useEffect(() => {
    const unsubscribe = subscribeAppearance(setAppearance);
    return () => {
      unsubscribe();
    };
  }, []);
  return appearance;
}

/** Increments whenever `<html>`'s attributes change (mode switches land after a View Transition). */
export function useHtmlVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const observer = new MutationObserver(() => setVersion((v) => v + 1));
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);
  return version;
}

/**
 * Reads custom properties as computed on `ref`'s element (its scope and the current mode).
 * `key` changes when they should be re-read (scope key + html version).
 */
export function useTokens(
  ref: RefObject<HTMLElement | null>,
  names: readonly string[],
  key: string,
): Record<string, string> {
  const [values, setValues] = useState<Record<string, string>>({});
  const list = names.join(" ");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || key === "") return;
    const style = getComputedStyle(el);
    setValues(
      Object.fromEntries(list.split(" ").map((n) => [n, style.getPropertyValue(n).trim()])),
    );
  }, [ref, list, key]);
  return values;
}
