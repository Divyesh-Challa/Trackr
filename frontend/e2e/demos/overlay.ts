/**
 * Runs inside every page of the recording (addInitScript). Draws the caption, the hook banner and
 * a tap ripple on the page itself, so they are part of the screen capture and survive navigation:
 * state lives in sessionStorage, with a memory copy for pages where it is blocked (about:blank).
 */
export const OVERLAY_SCRIPT = `
(() => {
  const KEY = "__demo_overlay";
  let memory = { caption: "", hook: "" };
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || memory; } catch { return memory; } };
  const save = (s) => { memory = s; try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  const el = (id, css) => {
    let n = document.getElementById(id);
    if (!n) { n = document.createElement("div"); n.id = id; n.setAttribute("aria-hidden", "true"); n.style.cssText = css; document.documentElement.appendChild(n); }
    return n;
  };
  // next dev draws its own round "N" badge over the bottom-left corner; keep it out of the take.
  const hideDev = () => { if (document.head && !document.getElementById("__demo-style")) { const st = document.createElement("style"); st.id = "__demo-style"; st.textContent = "nextjs-portal{display:none !important}"; document.head.appendChild(st); } };
  const font = "font:700 21px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;";
  const render = () => {
    if (!document.documentElement) return;
    hideDev();
    const s = load();
    const cap = el("__demo-caption", "position:fixed;left:16px;right:16px;bottom:84px;z-index:2147483647;pointer-events:none;padding:12px 14px;border-radius:14px;background:rgba(15,23,42,.92);color:#fff;letter-spacing:-.01em;" + font);
    cap.textContent = s.caption || ""; cap.style.display = s.caption ? "block" : "none";
    const hook = el("__demo-hook", "position:fixed;left:16px;right:16px;top:28px;z-index:2147483647;pointer-events:none;padding:16px;border-radius:16px;background:#fde047;color:#111827;box-shadow:0 6px 24px rgba(0,0,0,.25);" + font.replace("21px", "27px"));
    hook.textContent = s.hook || ""; hook.style.display = s.hook ? "block" : "none";
  };
  window.__demoSet = (patch) => { save({ ...load(), ...patch }); render(); };
  const ripple = (e) => {
    if (!document.documentElement) return;
    const r = document.createElement("div");
    r.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(250,204,21,.55);border:3px solid #eab308;left:" + e.clientX + "px;top:" + e.clientY + "px;transition:transform .45s ease-out,opacity .45s ease-out;";
    document.documentElement.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = "scale(1.8)"; r.style.opacity = "0"; });
    setTimeout(() => r.remove(), 600);
  };
  document.addEventListener("pointerdown", ripple, true);
  document.addEventListener("DOMContentLoaded", render);
  render();
})();
`;
