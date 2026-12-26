/** A pasted or typed code reduced to its digits, capped at the code length. */
export function digitsOnly(value: string, length = 6): string {
  return value.replace(/\D/g, "").slice(0, length);
}
