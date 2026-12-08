import { APPEARANCE_OPTIONS, APPEARANCE_STORAGE_KEY } from "./preferences";

/**
 * The inline `<head>` script (ADR-0012 revision 1.5): applies the stored appearance before first
 * paint, so there is no flash of the wrong mode. It must stay the only inline script; the step 4.3
 * CSP allows it by hash (`docs/security.md`), and a test fails if it changes without the hash.
 *
 * It writes only allow-listed values (the same lists as `parseAppearance`); anything else, or any
 * error (storage disabled, bad JSON), leaves the HTML defaults in place.
 */
export const APPEARANCE_SCRIPT = `(function(){try{var d=document.documentElement,o=${JSON.stringify(APPEARANCE_OPTIONS)},p=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)})||"{}"),k,v;if(!p||typeof p!=="object")return;for(k in o){v=p[k];if(o[k].indexOf(v)<0)continue;if(v==="system")v=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.setAttribute("data-"+k,v)}}catch(e){}})();`;

/**
 * `sha256-…` source expression of `APPEARANCE_SCRIPT` for the CSP `script-src` (step 4.3).
 * Recorded in `docs/security.md`; `head-script.test.ts` recomputes it.
 */
export const APPEARANCE_SCRIPT_CSP_HASH = "sha256-ReAphmRCY7FGE1KoVRKQJN5rA5h//yLe9iEcdrYgct8=";
