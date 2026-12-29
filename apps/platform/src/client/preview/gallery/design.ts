import type { GalleryState } from "./types";

/** Reference pages for the design system, at addresses of their own: `/__preview/<id>`. */
export const DESIGN = [
  {
    id: "tokens",
    title: "Colours, type and spacing",
    description: "Every brand's tokens in light and dark, with their contrast.",
  },
  {
    id: "primitives",
    title: "Buttons, fields and other parts",
    description: "Every shared component in all of its states.",
  },
  {
    id: "og",
    title: "Link preview image",
    description: "The picture a shared link to the site shows (1200 × 630).",
    sizes: [1200],
  },
] as const satisfies readonly GalleryState[];
