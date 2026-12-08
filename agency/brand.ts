import type { Brand } from "@orvix-ai-crm/config";

/** Orvix Systems: Lagoon palette, Direction B · Assurance, mark 1 · Orbit gap (design-system §2, §5). */
export const brand: Brand = {
  name: "Orvix Systems",
  logo: {
    mark: "assets/mark.svg",
    tile: "assets/tile.svg",
    wordmark: { lead: "Orvix", trail: "Systems" },
  },
  tokens: {
    primary: "#0F7F79",
    primaryDark: "#14A19A",
    secondary: "#3A2E29",
    tint: "#E2EBEA",
    roundness: 0.55,
    heading: "serif",
  },
};
