// AIVA chat widget. Paste this before </body> on any website:
//   <script src="https://YOUR-AIVA/widget.js" data-business="biz_123" async></script>
// Optional: data-color="#0f766e"  data-label="Chat with us"  data-position="left"
(() => {
  const script = document.currentScript;
  const business = script?.dataset.business;
  if (!business) return console.error("[AIVA] data-business is missing on the widget script tag");
  const { color = "#4f46e5", label = "Chat with us", position = "right" } = script.dataset;
  const origin = new URL(script.src).origin;
  const side = position === "left" ? "left" : "right";

  // A shadow root keeps the page's CSS out of the widget and vice versa.
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      button { position: fixed; ${side}: 20px; bottom: 20px; z-index: 2147483000; width: 60px; height: 60px;
        border: 0; border-radius: 50%; color: #fff; cursor: pointer; display: grid; place-items: center;
        box-shadow: 0 8px 28px rgba(0,0,0,.28); transition: transform .15s; }
      button:hover { transform: scale(1.06); }
      button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
      svg { width: 28px; height: 28px; }
      iframe { position: fixed; ${side}: 20px; bottom: 92px; z-index: 2147483000; width: 384px;
        height: min(620px, calc(100dvh - 112px)); border: 0; border-radius: 18px; background: #0b0d17;
        box-shadow: 0 18px 60px rgba(0,0,0,.35); }
      iframe[hidden] { display: none; }
      @media (max-width: 460px) {
        iframe { inset: 0; width: 100%; height: 100dvh; border-radius: 0; }
      }
      @media (prefers-reduced-motion: reduce) { button { transition: none; } }
    </style>
    <button type="button" aria-expanded="false">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-8 8H4l2-3.2A8 8 0 1 1 21 12Z"/>
      </svg>
    </button>`;
  const button = root.querySelector("button");
  button.style.background = color;
  button.setAttribute("aria-label", label);
  button.title = label;

  let frame;
  function toggle(open = !frame || frame.hidden) {
    if (open && !frame) {
      // Nothing is loaded until a visitor actually opens the chat.
      frame = document.createElement("iframe");
      frame.src = `${origin}/embed/${encodeURIComponent(business)}`;
      frame.title = label;
      frame.allow = "microphone";
      root.append(frame);
    }
    if (frame) frame.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) frame.focus();
    else button.focus();
  }

  button.addEventListener("click", () => toggle());
  addEventListener("message", (e) => {
    if (e.origin === origin && e.source === frame?.contentWindow && e.data === "aiva:close") toggle(false);
  });

  const mount = () => document.body.append(host);
  if (document.body) mount();
  else addEventListener("DOMContentLoaded", mount);
})();
