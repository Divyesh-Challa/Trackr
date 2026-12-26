// Workday's application flow differs from the single-page boards: each step renders in place after
// sign-in, its dropdowns are buttons that open a listbox, and a Review page replaces the form before Submit.
import { clean, visible, wait } from "./dom";

export const onWorkday = /\.myworkday(jobs|site)\.com$/.test(location.hostname);

/** The step the applicant is on, such as "My Information", from Workday's progress bar. */
export const workdayStep = () => clean(document.querySelector('[data-automation-id="progressBarActiveStep"] > label:last-of-type')?.textContent);

/** A dropdown's chosen option, or "" while it still reads "Select One". */
export function chosen(button: HTMLButtonElement): string {
  const text = clean(button.innerText);
  return /^(select one|select|sélectionner)$/i.test(text) ? "" : text;
}

/** Workday's "Save and Continue" (or "Next") button, which leaves the current step. */
export const isNextButton = (el: Element | null) =>
  Boolean(el?.closest('[data-automation-id="pageFooterNextButton"], [data-automation-id="bottom-navigation-next-button"]')) ||
  /^(save and continue|next|continue)$/i.test(clean((el?.closest("button") as HTMLElement | null)?.innerText));

/** The full pointer sequence of a real click: Workday's listbox buttons and options react to more than `click`. */
function press(el: Element) {
  const init = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 };
  el.dispatchEvent(new PointerEvent("pointerdown", init));
  el.dispatchEvent(new MouseEvent("mousedown", init));
  el.dispatchEvent(new PointerEvent("pointerup", init));
  el.dispatchEvent(new MouseEvent("mouseup", init));
  el.dispatchEvent(new MouseEvent("click", init));
}

/** The listbox a button opened: the one it controls, else one that wasn't on the page before the press. */
async function openListbox(button: HTMLButtonElement): Promise<HTMLElement | null> {
  const before = new Set(document.querySelectorAll('[role="listbox"]'));
  press(button);
  for (let i = 0; i < 30; i++) {
    await wait(50);
    const owned = document.getElementById(button.getAttribute("aria-controls") ?? "");
    const list =
      (owned?.matches('[role="listbox"]') ? owned : owned?.querySelector<HTMLElement>('[role="listbox"]')) ??
      [...document.querySelectorAll<HTMLElement>('[role="listbox"]')].find((l) => !before.has(l) && visible(l));
    if (list?.querySelector('[role="option"]')) return list;
  }
  return null;
}

/**
 * Opens a dropdown, asks `answer` for one of its real options and clicks it. Without a match it closes the
 * list untouched. `value` is what Trackr would pick, for a hint when the list never opened.
 */
export async function fillListbox(button: HTMLButtonElement, answer: (options?: string[]) => string): Promise<{ done: boolean; value: string; options?: string[] }> {
  const list = await openListbox(button);
  if (!list) return { done: false, value: answer() };
  const rows = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
  const options = rows.map((r) => clean(r.innerText)).filter(Boolean);
  const value = answer(options);
  const row = value ? rows.find((r) => clean(r.innerText) === value) : undefined;
  if (row) {
    press(row.querySelector('[data-automation-id="promptOption"]') ?? row);
    await wait(150);
    return { done: !button.isConnected || chosen(button) !== "", value, options };
  }
  list.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
  await wait(100);
  if (list.isConnected && visible(list)) press(button);
  return { done: false, value, options };
}
