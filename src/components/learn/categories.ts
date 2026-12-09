export const LEARN_CATEGORIES = [
  "How to Use the App",
  "Scale & Tickets",
  "Copper & Metal Grading",
  "Pull-a-Part Yard",
  "Safety",
  "Equipment",
] as const;

export type LearnCategory = (typeof LEARN_CATEGORIES)[number];
