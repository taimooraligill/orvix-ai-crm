import type { Brand } from "@orvix-ai-crm/config";

/** Cairnfield Realty (fictional, always badged "Demo"): Brass & Pine preset (design-system §5). */
export const brand: Brand = {
  name: "Cairnfield Realty",
  logo: {
    mark: "assets/mark.svg",
    wordmark: { lead: "Cairnfield", trail: "Realty" },
  },
  tokens: {
    // Brass & Pine uses the same seed for dark mode, so `primaryDark` is omitted.
    primary: "#E0A82E",
    secondary: "#2F4A3E",
    tint: "#E3E7E2",
    roundness: 0.55,
    heading: "sans",
  },
};
