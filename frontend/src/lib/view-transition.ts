import { flushSync } from "react-dom";

const canAnimate = () =>
  typeof document !== "undefined" && "startViewTransition" in document && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Morphs `from` into the element marked `data-morph={name}` after `update` renders (feed row title → job panel title).
 * Names are set only for the transition, so no other view transition (theme change) picks them up.
 */
export function morphFrom(from: Element | null | undefined, name: string, update: () => void) {
  if (!(from instanceof HTMLElement) || !canAnimate()) return update();
  const targets = () => document.querySelectorAll<HTMLElement>(`[data-morph="${name}"]`);
  targets().forEach((el) => (el.style.viewTransitionName = "none"));
  from.style.viewTransitionName = name;
  const t = document.startViewTransition(() => {
    from.style.viewTransitionName = "";
    flushSync(update);
    targets().forEach((el) => (el.style.viewTransitionName = name));
  });
  t.finished.finally(() => targets().forEach((el) => (el.style.viewTransitionName = "")));
}

/**
 * Runs `update` in a view transition where every `[data-glide]` element keeps its identity (`match-element`),
 * so a card moved to another column glides there. `done` says when the DOM shows the change, for updates that
 * render asynchronously (React Query cache writes); the old frame stays up for at most 300ms while it waits.
 */
export function glide(update: () => void, done: () => boolean) {
  if (!canAnimate()) return update();
  const root = document.documentElement;
  root.dataset.gliding = "";
  const t = document.startViewTransition(async () => {
    update();
    for (let waited = 0; !done() && waited < 300; waited += 16) await new Promise((r) => setTimeout(r, 16));
  });
  t.finished.finally(() => delete root.dataset.gliding);
}
