import type { SetupStep } from "@/lib/first-win";

export const TITLES: Record<SetupStep, string> = {
  Resume: "Start with your resume",
  "How you heard about Trackr": "How did you hear about Trackr?",
  "Check what we read": "Check what we read",
  "What you want": "What you want",
  "Where you can work": "Where you can work",
  Matches: "Your top matches",
  Tailor: "Tailor one bullet",
  "Trial card": "Try Pro free",
};

export const WHY: Record<SetupStep, string> = {
  Resume: "Your resume drives job matches, tailoring and the apply kit. We read it once and you can edit everything after.",
  "How you heard about Trackr": "Optional. It tells us which channels are worth our time. Nothing else uses it.",
  "Check what we read": "Fix anything we got wrong. These three fields drive which roles fit your graduation date.",
  "What you want": "Your feed opens on these, and the morning email lists new roles in these provinces, fields and terms.",
  "Where you can work": "Some postings are only open to citizens or permanent residents. We can leave those out of your feed.",
  Matches: "Open roles from your feed that fit best. Save one to your board and it's tracked from here.",
  Tailor: "One bullet from your resume, rewritten for the role you saved. It only rephrases what you wrote and never adds anything.",
  "Trial card": "Everything here works without paying. Pro adds more AI tools and unlimited tracking.",
};
