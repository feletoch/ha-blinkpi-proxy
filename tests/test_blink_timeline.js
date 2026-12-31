// Regression: the Frigate viewer uses a padded range clip and exposes a scrub timeline.
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

function makeEl(id) {
  return {
    id, innerHTML: "", hidden: false, style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    insertBefore() {}, getAttribute() { return null; },
  };
}
const els = { viewer: makeEl("viewer"), panel: makeEl("panel"), grid: makeEl("grid") };
const root = {
  getElementById: (id) => els[id] || null,
  addEventListener() {}, querySelector() { return null; },
};
class HTMLElement {
  attachShadow() { return root; }
  addEventListener() {}
}
const customElements = { _map: {}, get(n) { return this._map[n]; }, define(n, c) { this._map[n] = c; } };
const ctx = {
  HTMLElement, customElements,
  window: { innerWidth: 390, innerHeight: 844, customCards: [] },
  document: { createElement: () => makeEl("div"), addEventListener() {}, removeEventListener() {} },
  console, setTimeout, clearTimeout, setInterval, clearInterval,
};
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(__dirname + "/../custom_components/blinkpi/blink-alerts-card.js", "utf8"),
  ctx,
);
const Card = customElements._map["blink-alerts-card"];

function openWith(cfg) {
  const card = new Card();
  card.setConfig(Object.assign({
    blink_url: "http://x",
    frigate_client_id: "frigate",
    pad_seconds: 60,
    frigate_proxy_base: "/api/blinkpi/TOK/frigate-clip",
  }, cfg || {}));
  card._root = root;
  card._items_cache = [{
    kind: "frigate",
    event: { id: "e1", camera: "front_door", label: "person", start_time: 1000.4, end_time: 1010.6, has_clip: true, has_snapshot: true },
    clip: null,
  }];
  els.panel.innerHTML = "";
  card._openViewer(0);
  return els.panel.innerHTML;
}

// 1. With a proxy base, the viewer loads the padded window and shows the timeline.
const html = openWith();
assert(
  html.includes("/api/blinkpi/TOK/frigate-clip?camera=front_door&amp;start=940&amp;end=1071"),
  "padded range URL missing: " + html.slice(0, 500),
);
assert(html.includes('class="tl-range"'), "timeline range input missing");
assert(html.includes("data-eventclip="), "fallback event clip attribute missing");

// 2. Without a proxy base, behaviour is exactly as before (event clip, no timeline).
const plain = openWith({ frigate_proxy_base: "" });
assert(plain.includes("/clip.mp4"), "plain clip URL missing");
assert(!plain.includes('class="tl-range"'), "timeline should not render without a proxy base");

// 3. pad_seconds: 0 also disables the padded window.
const nopad = openWith({ pad_seconds: 0 });
assert(!nopad.includes('class="tl-range"'), "timeline should not render with pad_seconds 0");

console.log("TIMELINE OK");
