import type { Copy } from "@orvix-ai-crm/config";

/** US English. Limits: design-system §12 (checked by `white-label:validate`). */
export const copy: Copy = {
  hero: {
    eyebrow: "Homes for sale and rent",
    headline: "See the right homes, on your schedule.",
    subhead:
      "Ask about any listing, get answers drawn from our own property details, and book a showing with one of our agents.",
    primaryAction: "Book a showing",
    secondaryAction: "Browse listings",
  },
  valueProps: [
    {
      title: "Answers you can check",
      body: "Every answer cites the listing or policy it came from, so you can verify it.",
    },
    {
      title: "Showings that never clash",
      body: "Times are checked against each agent's live calendar before anything is booked.",
    },
    {
      title: "You approve every booking",
      body: "The assistant proposes a time. Nothing is booked until you confirm it.",
    },
  ],
  faq: [
    {
      question: "Is the assistant a real person?",
      answer:
        "No. It is an AI assistant that answers from our listings and policies. When it can't answer, it can book you a call with one of our agents.",
    },
    {
      question: "How do I book a showing?",
      answer:
        "Ask for a time, pick one of the open slots, and confirm it. You get a reference number right away.",
    },
    {
      question: "Can I reschedule or cancel?",
      answer:
        "Yes. Give the assistant your reference number and the email address on the booking. Any change waits for your confirmation.",
    },
    {
      question: "Do you give mortgage or legal advice?",
      answer:
        "No. We share listing details and arrange showings. For financing or legal questions, please speak to a licensed professional.",
    },
  ],
  cta: {
    headline: "Ready to see it in person?",
    action: "Book a showing",
  },
};
