import type { Copy } from "@orvix-ai-crm/config";

/**
 * Orvix Systems landing copy (1.7): US English, calm and plain, no invented numbers (design-system
 * §12). The value props are the landing page's proof strip: guarantees that hold by construction.
 */
export const copy: Copy = {
  hero: {
    eyebrow: "AI booking assistant and CRM",
    headline: "Turn every inquiry into a confirmed booking.",
    subhead:
      "An AI assistant that answers from your own information, qualifies each lead and books into your live calendar. Nothing is booked until the customer confirms.",
    primaryAction: "Open the demo",
    secondaryAction: "How it works",
  },
  valueProps: [
    {
      title: "Answers with sources",
      body: "Every answer cites the document or listing it came from, so anyone can check it.",
    },
    {
      title: "No double bookings",
      body: "The database refuses overlapping times, even when two people book at the same moment.",
    },
    {
      title: "The customer confirms",
      body: "The assistant proposes a time. Nothing is booked until the customer approves it.",
    },
    {
      title: "Your brand, your information",
      body: "Each business gets its own name, colors, services and knowledge, in its own language.",
    },
  ],
  faq: [
    {
      question: "Is the demo real?",
      answer:
        "The software is real. The business, listings, agents and bookings are fictional sample data, labelled Demo, so you can try everything without affecting anyone.",
    },
    {
      question: "What happens if two people want the same time?",
      answer:
        "Only one booking can succeed. The database rejects the second, even when both arrive at the same moment, and the assistant offers the next open times instead.",
    },
    {
      question: "Can the assistant make a booking on its own?",
      answer:
        "No. It can suggest times and prepare a booking, but the booking is only made when the customer confirms it.",
    },
    {
      question: "Where do the answers come from?",
      answer:
        "From the information you provide: documents, policies and listings. Each answer shows its sources, and the assistant says when it doesn't know.",
    },
    {
      question: "Can it match our brand?",
      answer:
        "Yes. Name, logo, colors, services, opening hours and knowledge are configuration, so a new business is set up without changing the software.",
    },
    {
      question: "Which AI models does it use?",
      answer:
        "Widely used AI models, with automatic fallbacks when one is busy. If no live model is available, the demo shows recorded answers, always labelled Replay.",
    },
    {
      question: "What happens to what I type?",
      answer:
        "Outside AI services read it to write the answers. They may keep it, show it to their staff and use it to improve their products. We delete chats, contact details and bookings after 24 hours. Counts and times stay for 62 days, without text or names. We send no email.",
    },
  ],
  cta: {
    headline: "See it working on sample data.",
    action: "Open the demo",
  },
};
