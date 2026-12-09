"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Apply, Find, Tailor, Track } from "./WalkScenes";

/** One beat: how long it holds, where the cursor sits (a data-at target in the scene), and whether it clicks there. */
type Beat = { ms: number; at: string; click?: boolean };
type Step = { id: "find" | "tailor" | "apply" | "track"; label: string; title: string; heading: string; beats: Beat[] };

export const STEPS: Step[] = [
  {
    id: "find", label: "Find", title: "A role goes live. You see it minutes later.", heading: "New for you",
    beats: [{ ms: 500, at: "rest" }, { ms: 1300, at: "rest" }, { ms: 800, at: "save" }, { ms: 1600, at: "save", click: true }],
  },
  {
    id: "tailor", label: "Tailor", title: "Your own bullets, in the job's words.", heading: "Tailor for Shopify",
    beats: [{ ms: 800, at: "tailor" }, { ms: 1000, at: "tailor", click: true }, { ms: 1400, at: "use" }, { ms: 1800, at: "use", click: true }],
  },
  {
    id: "apply", label: "Apply", title: "The form fills from your profile. You press Submit.", heading: "Apply at Shopify",
    beats: [{ ms: 800, at: "fill" }, { ms: 1500, at: "fill", click: true }, { ms: 800, at: "submit" }, { ms: 1700, at: "submit", click: true }],
  },
  {
    id: "track", label: "Track", title: "The card moves to Applied by itself.", heading: "Your tracker",
    beats: [{ ms: 800, at: "card" }, { ms: 1000, at: "card", click: true }, { ms: 2200, at: "card" }],
  },
];

const last = (i: number) => STEPS[i].beats.length - 1;
const stepMs = (i: number) => STEPS[i].beats.reduce((n, x) => n + x.ms, 0);

/** Staged walkthrough of one student's loop: a cursor works through Find, Tailor, Apply and Track on a loop.
 *  Plays while on screen, has a Pause button, and is static (each step's finished frame) under reduced motion. */
export function Walkthrough() {
  const [step, setStep] = useState(0);
  const [beat, setBeat] = useState(0);
  const [prev, setPrev] = useState(-1);
  const [still, setStill] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    if (ref.current) io.observe(ref.current);
    return () => {
      mq.removeEventListener("change", sync);
      io.disconnect();
    };
  }, []);

  const playing = !still && visible && !paused;
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => {
      if (beat < last(step)) return setBeat(beat + 1);
      setPrev(step);
      setStep((step + 1) % STEPS.length);
      setBeat(0);
    }, STEPS[step].beats[beat].ms);
    return () => clearTimeout(id);
  }, [playing, step, beat]);

  // The cursor glides to the current beat's target, measured from the live scene so it lands right at any width.
  const at = STEPS[step].beats[beat].at;
  useLayoutEffect(() => {
    const box = panel.current;
    if (!box) return;
    const place = () => {
      const el = box.querySelector<HTMLElement>(`[data-scene="${step}"] [data-at="${at}"]`);
      if (!el) return;
      // Offsets ignore transforms, so the scene's fade and the tracker card's FLIP don't throw the aim off.
      let x = 0;
      let y = 0;
      for (let n: HTMLElement | null = el; n && n !== box; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft;
        y += n.offsetTop;
      }
      setCursor({ x: x + el.offsetWidth * 0.6, y: y + el.offsetHeight * 0.6 });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box);
    return () => ro.disconnect();
  }, [step, at, beat]);

  const click = !still && STEPS[step].beats[beat].click;
  const s = STEPS[step];

  return (
    <div ref={ref} id="how" className="scroll-mt-20">
      <div className="glow overflow-hidden rounded-xl bg-surface text-left shadow-xl">
        <div className="flex items-center gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
          <p key={s.id} className="fade-in font-display text-lg font-bold tracking-tight text-slate-950">{s.heading}</p>
          <span className="ml-auto text-sm text-slate-500">Sample data</span>
          {!still && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Play walkthrough" : "Pause walkthrough"}
              className="press -mr-2 grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-950"
            >
              {paused ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
            </button>
          )}
        </div>
        <div ref={panel} role="tabpanel" id="walk-panel" aria-labelledby={`walk-${s.id}`} className="relative h-[31rem] overflow-hidden sm:h-[22rem]">
          {STEPS.map((t, i) => {
            const on = i === step;
            // The outgoing scene fades out on its finished frame; the rest wait, reset, on their first.
            const b = still ? last(i) : on ? beat : i === prev ? last(i) : 0;
            return (
              <div key={t.id} data-scene={i} inert={!on} className={`walk-scene absolute inset-0 px-5 pb-5 pt-4 sm:px-7 sm:pb-7 ${on ? "" : "walk-scene-off"}`}>
                {t.id === "find" && <Find b={b} />}
                {t.id === "tailor" && <Tailor b={b} />}
                {t.id === "apply" && <Apply b={b} />}
                {t.id === "track" && <Track b={b} />}
              </div>
            );
          })}
          {!still && cursor && (
            <span aria-hidden className="walk-cursor" style={{ transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)` }}>
              {click && <span key={`${step}-${beat}`} className="walk-click" />}
              <svg width="18" height="20" viewBox="0 0 18 20" className={click ? "walk-press" : undefined} key={`p${step}-${beat}`}>
                <path d="M1.5 1.5v14.2l3.9-3.6 2.6 6 2.7-1.2-2.6-5.9h5.4z" fill="#0a0a0a" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="How it works" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map((t, i) => {
          const on = i === step;
          return (
            <button
              key={t.id}
              id={`walk-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="walk-panel"
              onClick={() => {
                if (i !== step) setPrev(step);
                setStep(i);
                setBeat(0);
              }}
              className={`press relative flex flex-col justify-start overflow-hidden rounded-lg px-3 py-3 text-left transition-colors ${on ? "bg-surface shadow-sm" : "hover:bg-slate-100"}`}
            >
              <span className={`block text-base font-medium ${on ? "text-slate-950" : "text-slate-600"}`}>
                <span className="mr-2 tabular-nums text-slate-400">{i + 1}</span>
                {t.label}
              </span>
              <span className="mt-1 hidden text-sm leading-snug text-slate-600 sm:block">{t.title}</span>
              {on && !still && (
                <span
                  key={step}
                  aria-hidden
                  className="walk-bar absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent"
                  style={{ animationDuration: `${stepMs(i)}ms`, animationPlayState: playing ? "running" : "paused" }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
