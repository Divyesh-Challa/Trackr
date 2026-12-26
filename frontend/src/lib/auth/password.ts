export const MIN_PASSWORD = 8;

export interface Strength {
  /** 0 (too short) to 4 (strong). */
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too short" | "Weak" | "Fair" | "Good" | "Strong";
}

const LABELS: Strength["label"][] = ["Too short", "Weak", "Fair", "Good", "Strong"];

/** Counts length and character variety only; Supabase enforces nothing beyond the 8-character minimum. */
export function passwordStrength(pw: string): Strength {
  if (pw.length < MIN_PASSWORD) return { score: 0, label: LABELS[0] };
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  let score = 1;
  if (pw.length >= 12 || classes >= 3) score = 2;
  if (pw.length >= 12 && classes >= 3) score = 3;
  if (pw.length >= 16 && classes >= 3) score = 4;
  return { score: score as Strength["score"], label: LABELS[score] };
}

/** A pasted or typed code reduced to its digits, capped at the code length. */
export function digitsOnly(value: string, length = 6): string {
  return value.replace(/\D/g, "").slice(0, length);
}
