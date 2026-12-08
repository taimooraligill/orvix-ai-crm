import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * Office hours in Eastern Time (the Atlanta office; `America/New_York` is the IANA zone for US
 * Eastern). Agents are synthetic and shown with monogram avatars (owner, 2026-12-08).
 */
export const booking: VerticalConfig["booking"] = {
  timezone: "America/New_York",
  slotStepMin: 15,
  leadTimeHours: 2,
  horizonDays: 21,
  weeklyHours: {
    mon: [["09:00", "17:30"]],
    tue: [["09:00", "17:30"]],
    wed: [["09:00", "17:30"]],
    thu: [["09:00", "17:30"]],
    fri: [["09:00", "17:30"]],
    sat: [["10:00", "14:00"]],
    sun: [],
  },
  resources: [
    {
      key: "maya-chen",
      name: "Maya Chen",
      kind: "agent",
      roleTitle: "Senior Buyer's Agent",
      services: ["in-person-showing", "virtual-showing", "buyer-consultation"],
    },
    {
      key: "daniel-ortiz",
      name: "Daniel Ortiz",
      kind: "agent",
      roleTitle: "Leasing and Relocation Agent",
      services: ["in-person-showing", "virtual-showing"],
    },
    {
      key: "priya-raman",
      name: "Priya Raman",
      kind: "agent",
      roleTitle: "Buyer Consultant",
      services: ["virtual-showing", "buyer-consultation"],
      // Works Tuesday to Saturday, with a lunch break.
      weeklyHours: {
        mon: [],
        tue: [
          ["10:00", "13:00"],
          ["14:00", "18:00"],
        ],
        wed: [
          ["10:00", "13:00"],
          ["14:00", "18:00"],
        ],
        thu: [
          ["10:00", "13:00"],
          ["14:00", "18:00"],
        ],
        fri: [
          ["10:00", "13:00"],
          ["14:00", "18:00"],
        ],
        sat: [["10:00", "14:00"]],
        sun: [],
      },
    },
  ],
  holidays: [
    { date: "01-01", name: "New Year's Day" },
    { date: "07-04", name: "Independence Day" },
    { date: "12-25", name: "Christmas Day" },
    { date: "2027-05-31", name: "Memorial Day" },
    { date: "2027-09-06", name: "Labor Day" },
    { date: "2027-11-25", name: "Thanksgiving Day" },
  ],
};
