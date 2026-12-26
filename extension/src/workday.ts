// Workday's application flow differs from the single-page boards: each step renders in place after
// sign-in, its dropdowns are buttons that open a listbox, and a Review page replaces the form before Submit.
import { clean, visible, wait } from "./dom";

export const onWorkday = /\.myworkday(jobs|site)\.com$/.test(location.hostname);

/** The step the applicant is on, such as "My Information", from Workday's progress bar. */
export const workdayStep = () => clean(document.querySelector('[data-automation-id="progressBarActiveStep"] > label:last-of-type')?.textContent);

const UNSET = /^(select one|select|sélectionner)$/i;

/** A dropdown's chosen option, or "" while it still reads "Select One". */
export function chosen(button: HTMLButtonElement): string {
  const text = clean(button.innerText);
  return UNSET.test(text) ? "" : text;
}

/** A Workday multiselect's chosen items, such as the "Canada (+1)" pill in Country Phone Code; its search box stays empty. */
export const pills = (input: Element) =>
  [...(input.closest('[data-automation-id="multiSelectContainer"]')?.querySelectorAll('[data-automation-id="selectedItem"] [data-automation-id="promptOption"]') ?? [])]
    .map((p) => clean(p.textContent))
    .join(", ");

/** Files an upload area already holds: Workday empties its file input as soon as an upload finishes. */
export const uploaded = (input: Element) =>
  [...(input.closest('[data-automation-id="attachments-FileUpload"]')?.querySelectorAll('[data-automation-id="file-upload-item-name"]') ?? [])]
    .map((n) => clean(n.textContent))
    .join(", ");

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

/** The listbox a press opened: the one the trigger controls, else one that wasn't on the page before. */
async function openListbox(trigger: HTMLElement): Promise<HTMLElement | null> {
  const before = new Set(document.querySelectorAll('[role="listbox"]'));
  press(trigger);
  for (let i = 0; i < 30; i++) {
    await wait(50);
    const owned = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
    const list =
      (owned?.matches('[role="listbox"]') ? owned : owned?.querySelector<HTMLElement>('[role="listbox"]')) ??
      [...document.querySelectorAll<HTMLElement>('[role="listbox"]')].find((l) => !before.has(l) && visible(l));
    if (list?.querySelector('[role="option"]')) return list;
  }
  return null;
}

/**
 * A multiselect's list stays open after a pick, and a dropdown's stays open after a miss. Neither closes
 * on Escape. A dropdown button toggles its list, but Workday sometimes ignores the press that should close
 * it, so the button is pressed until it reports the list closed. A multiselect's list closes on a press
 * elsewhere on the page.
 */
async function closeListbox(trigger: HTMLElement, list: HTMLElement) {
  if (!(trigger instanceof HTMLButtonElement)) {
    press(document.body);
    await wait(200);
    return;
  }
  const open = () => trigger.getAttribute("aria-expanded") === "true" || (list.isConnected && visible(list));
  for (let i = 0; i < 3 && open(); i++) {
    press(trigger);
    await wait(300);
  }
}

/**
 * Opens a dropdown (a listbox button, or a multiselect's search box), asks `answer` for one of its real
 * options and clicks it; without a match it closes the list untouched. `value` is what Trackr would pick,
 * for a hint when the list never opened. `isSet` reads whether the page took the pick.
 */
export async function fillListbox(
  trigger: HTMLElement,
  answer: (options?: string[]) => string,
  isSet: () => boolean
): Promise<{ done: boolean; value: string }> {
  const list = await openListbox(trigger);
  if (!list) return { done: false, value: answer() };
  const rows = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
  // Workday lists "Select One" as the first option; it is the empty answer, not a choice.
  const options = rows.map((r) => clean(r.innerText)).filter((o) => o && !UNSET.test(o));
  const value = answer(options);
  const row = value ? rows.find((r) => clean(r.innerText) === value) : undefined;
  if (row) {
    press(row.querySelector('[data-automation-id="promptOption"]') ?? row);
    await wait(200);
  }
  await closeListbox(trigger, list);
  return { done: Boolean(row) && (!trigger.isConnected || isSet()), value };
}
