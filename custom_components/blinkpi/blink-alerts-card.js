// Blink + Frigate Alerts — merged alert grid for Home Assistant
// Pairs a Frigate detection with the Blink clip recorded around the same time.
console.info(
  "%c BLINK-FRIGATE-ALERTS %c v1.4 ",
  "background:#0a84ff;color:#fff;border-radius:3px 0 0 3px;padding:2px 4px",
  "background:#333;color:#fff;border-radius:0 3px 3px 0;padding:2px 4px",
);

class BlinkAlertsCard extends HTMLElement {
  static get properties() { return { hass: { attribute: false } }; }

  setConfig(config) {
    const c = Object.assign(
      {
        frigate_client_id: "frigate",
        cameras: ["front_door"],
        labels: ["person", "car"],
        event_count: 12,
        blink_url: "http://192.168.1.166:8080",
        pair_window: 30,
        max_height: "calc(100vh - 70px)",
        title: "Recent alerts",
        pad_seconds: 30,
        frigate_proxy_base: "",
      },
      config || {},
    );
    if (!c.blink_url) throw new Error("blink_url is required");
    c.blink_url = String(c.blink_url).replace(/\/+$/, "");
    this._config = c;
    this._shown = c.event_count;
    this._closed = false;
    if (this._root) this._render();
  }

  static getStubConfig() {
    return {
      frigate_client_id: "frigate",
      cameras: ["front_door"],
      labels: ["person", "car"],
      event_count: 12,
      blink_url: "http://192.168.1.166:8080",
      pair_window: 30,
      pad_seconds: 30,
    };
  }

  getCardSize() { return 6; }

  set hass(hass) {
    this._hass = hass;
    if (!this._started && hass && hass.connection) {
      this._started = true;
      this._start();
    }
  }

  connectedCallback() {
    this._closed = false;
    if (!this._root) {
      this._root = this.attachShadow({ mode: "open" });
      this._root.innerHTML = `
        <style>
          :host { display: block; }
          .wrap { position: relative; }
          .grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
            gap: 8px;
            overflow-y: auto;
            max-height: ${this._config ? this._config.max_height : "calc(100vh - 70px)"};
            padding-right: 2px;
          }
          .tile {
            position: relative; overflow: hidden; border-radius: 12px;
            background: var(--secondary-background-color, #222);
            cursor: pointer; aspect-ratio: 16 / 9;
            box-shadow: 0 1px 3px rgba(0,0,0,.25);
          }
          .tile img { width: 100%; height: 100%; object-fit: cover; display: block; background: #111; }
          .tile .ph { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--secondary-text-color, #999); font-size: 12px; }
          .chip {
            position: absolute; padding: 2px 7px; border-radius: 999px;
            font-size: 11px; font-weight: 600; line-height: 16px; color: #fff;
            background: rgba(0,0,0,.62); backdrop-filter: blur(4px);
            pointer-events: none;
          }
          .chip.label { top: 6px; left: 6px; text-transform: capitalize; }
          .chip.pair { top: 6px; right: 6px; background: rgba(10,132,255,.85); }
          .chip.when { bottom: 6px; left: 6px; font-weight: 500; }
          .chip.dur { bottom: 6px; right: 6px; font-weight: 500; color: #ddd; }
          .empty { padding: 24px 8px; color: var(--secondary-text-color, #999); font-size: 14px; }
          .err { padding: 10px 4px; color: var(--error-color, #f66); font-size: 12px; }
          .warn { padding: 8px 4px; color: var(--warning-color, #e8a33d); font-size: 12px; }
          .more {
            grid-column: 1 / -1; padding: 10px 12px; border-radius: 10px; cursor: pointer;
            border: 1px solid var(--divider-color, rgba(128,128,128,.35));
            background: transparent; color: var(--primary-text-color, #eee); font-size: 13px;
          }
          .more:hover { background: rgba(128,128,128,.12); }

          .viewer { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.72); padding: 16px; }
          .viewer[hidden] { display: none; }
          .panel {
            width: min(920px, 96vw); max-height: 92vh; overflow-y: auto;
            background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color, #eee);
            border-radius: 16px; padding: 14px 16px 16px; box-sizing: border-box;
          }
          .panel h3 { margin: 0 0 2px; font-size: 16px; font-weight: 600; }
          .panel .sub { color: var(--secondary-text-color, #aaa); font-size: 12px; margin-bottom: 10px; }
          .panel h4 { margin: 12px 0 4px; font-size: 13px; font-weight: 600; color: var(--secondary-text-color, #bbb); }
          .panel video { width: 100%; max-height: 56vh; background: #000; border-radius: 10px; display: block; }
          .tl { position: relative; margin-top: 8px; padding: 4px 0 2px; }
          .tl-band { position: absolute; top: 4px; height: 10px; border-radius: 3px; background: rgba(10,132,255,.35); border: 1px solid rgba(10,132,255,.8); pointer-events: none; }
          .tl-range { width: 100%; margin: 0; height: 18px; }
          .tl.in-event .tl-band { background: rgba(255,159,10,.45); border-color: rgba(255,159,10,.9); }
          .tl-label { font-size: 11px; color: var(--secondary-text-color, #aaa); margin-top: 2px; font-variant-numeric: tabular-nums; }
          .tl.no-codec .tl-range { display: none; }
          .panel img.big { width: 100%; border-radius: 10px; display: block; }
          .close {
            float: right; border: 0; background: transparent; color: var(--primary-text-color, #eee);
            font-size: 22px; line-height: 1; cursor: pointer; padding: 0 4px;
          }
          .note { font-size: 12px; color: var(--secondary-text-color, #999); margin-top: 6px; }
        </style>
        <div class="wrap">
          <div class="grid" id="grid"></div>
          <div class="viewer" id="viewer" hidden>
            <div class="panel" id="panel"></div>
          </div>
        </div>`;
      this._root.getElementById("grid").addEventListener("click", (ev) => {
        if (ev.target.closest(".more")) {
          this._shown += (this._config.event_count || 12);
          this._render();
          return;
        }
        const t = ev.target.closest("[data-idx]");
        if (t) this._openViewer(Number(t.dataset.idx));
      });
      this._root.getElementById("viewer").addEventListener("click", (ev) => {
        if (ev.target.id === "viewer" || ev.target.closest(".close")) this._closeViewer();
      });
      this._onKey = (ev) => { if (ev.key === "Escape") this._closeViewer(); };
      document.addEventListener("keydown", this._onKey, true);
      // Re-fit the tile grid when the card changes size (window resize, HA sidebar toggle, rotation).
      if (typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(() => this._layout());
        this._ro.observe(this);
      } else if (typeof window !== "undefined" && window.addEventListener) {
        this._onResize = () => this._layout();
        window.addEventListener("resize", this._onResize);
      }
    }
  }

  disconnectedCallback() {
    this._closed = true;
    if (this._unsub) { try { this._unsub(); } catch (_) {} this._unsub = null; }
    if (this._timer) clearInterval(this._timer);
    if (this._reloadTimer) clearTimeout(this._reloadTimer);
    if (this._onKey) document.removeEventListener("keydown", this._onKey, true);
    if (this._ro) { try { this._ro.disconnect(); } catch (_) {} this._ro = null; }
    if (this._onResize) { try { window.removeEventListener("resize", this._onResize); } catch (_) {} this._onResize = null; }
  }

  /**
   * Pick the column count so the 16:9 tiles fill the screen instead of shrinking into a row of
   * 170 px postage stamps on a big display. Evaluates 1..8 columns against the height this card
   * actually has (viewport minus the card's top offset) and keeps the closest fit, never letting
   * a tile go below ~150 px wide.
   *
   * The count is based on the initial number of events (event_count), NOT on how many have been
   * loaded since: otherwise "Load more" adds columns to keep the total height near the viewport
   * and every thumbnail gets smaller. Recompute only when the card width changes (rotate/resize).
   */
  _layout() {
    const grid = this._root && this._root.getElementById("grid");
    if (!grid) return;
    const gap = 8;
    const width = this.clientWidth || (typeof window !== "undefined" && window.innerWidth) || 1200;
    if (this._cols && this._colsWidth === width) {
      grid.style.gridTemplateColumns = `repeat(${this._cols}, minmax(0, 1fr))`;
      return;
    }
    const top = typeof this.getBoundingClientRect === "function" ? (this.getBoundingClientRect().top || 0) : 0;
    const vh = (typeof window !== "undefined" && window.innerHeight) || 900;
    const availH = Math.max(260, vh - top - 16);
    const all = this._items_cache || [];
    const initial = this._config && Number(this._config.event_count) > 0 ? Number(this._config.event_count) : 12;
    const n = Math.max(1, initial + 1);   // +1 item for the Load more button
    const maxCols = Math.max(1, Math.min(8, Math.floor((width + gap) / (150 + gap))));
    let bestCols = 1, bestScore = Infinity;
    for (let cols = 1; cols <= maxCols; cols++) {
      const rows = Math.ceil(n / cols);
      const tw = (width - gap * (cols - 1)) / cols;
      const th = tw * 9 / 16;
      const total = rows * th + gap * (rows - 1);
      // Penalise a single column on anything wider than a phone, and going far past the viewport.
      const score = Math.abs(total - availH) + (cols < 2 && width > 520 ? 500 : 0);
      if (score < bestScore) { bestScore = score; bestCols = cols; }
    }
    this._cols = bestCols;
    this._colsWidth = width;
    grid.style.gridTemplateColumns = `repeat(${bestCols}, minmax(0, 1fr))`;
  }

  async _start() {
    await this._load();
    this._subscribe();
    this._timer = setInterval(() => this._loadBlink().then(() => this._render()), 30000);
  }

  _subscribe() {
    if (this._unsub || !this._hass || !this._hass.connection) return;
    try {
      this._hass.connection
        .subscribeMessage(
          () => this._queueReload(),
          { type: "frigate/events/subscribe", instance_id: this._config.frigate_client_id },
        )
        .then((unsub) => { this._unsub = unsub; })
        .catch((e) => console.warn("blink-alerts: frigate subscribe failed", e));
    } catch (e) {
      console.warn("blink-alerts: frigate subscribe failed", e);
    }
  }

  _queueReload() {
    if (this._reloadTimer) clearTimeout(this._reloadTimer);
    this._reloadTimer = setTimeout(() => { this._reloadTimer = null; this._load(); }, 1500);
  }

  async _load() {
    this._error = null;
    try {
      const res = await this._hass.callWS({
        type: "frigate/events/get",
        instance_id: this._config.frigate_client_id,
        cameras: this._config.cameras,
        labels: this._config.labels,
        limit: 200,
        has_snapshot: true,
      });
      this._events = typeof res === "string" ? JSON.parse(res) : (res || []);
    } catch (e) {
      console.warn("blink-alerts: frigate load failed", e);
      this._error = "Frigate events unavailable: " + (e && e.message ? e.message : e);
    }
    await this._loadBlink();
    if (!this._closed) this._render();
  }

  async _loadBlink() {
    const ctl = new AbortController();
    // The Pi Zero W takes 2-6 s to build /api/clips once the clip list grows (500+ clips),
    // so a 4 s abort made a healthy Pi show as "BlinkPi offline".
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(this._config.blink_url + "/api/clips", { cache: "no-store", signal: ctl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      this._clips = j.clips || [];
      this._blinkErr = null;
    } catch (e) {
      const why = e && e.name === "AbortError" ? "timed out" : (e && e.message ? e.message : String(e));
      const kept = this._clips && this._clips.length ? " — last known Blink clips kept" : "";
      this._blinkErr = "BlinkPi offline (" + why + ")" + kept;
      if (!this._clips) this._clips = [];
    } finally {
      clearTimeout(timer);
    }
  }

  _norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }

  _cameraMatches(frigateCam, blinkCam) {
    const a = this._norm(frigateCam), b = this._norm(blinkCam);
    return a === b || a.endsWith(b) || b.endsWith(a);
  }

  _pair(event, clips, used) {
    const w = Number(this._config.pair_window) || 30;
    let best = null, bestScore = Infinity;
    for (const c of clips) {
      if (used.has(c.rel_path)) continue;
      if (!this._cameraMatches(event.camera, c.camera)) continue;
      const d = c.timestamp_unix - event.start_time;
      const endLag = c.timestamp_unix - (event.end_time || event.start_time);
      const ok = Math.abs(d) <= w || (d >= -5 && endLag <= w);
      if (!ok) continue;
      const score = Math.abs(d);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  _items() {
    const evs = (this._events || []).slice().sort((a, b) => (b.start_time || 0) - (a.start_time || 0));
    const clips = (this._clips || []).slice().sort((a, b) => (b.timestamp_unix || 0) - (a.timestamp_unix || 0));
    const used = new Set();
    const items = [];
    for (const e of evs) {
      const c = this._pair(e, clips, used);
      if (c) used.add(c.rel_path);
      items.push({ kind: c ? "pair" : "frigate", event: e, clip: c || null, ts: e.start_time || 0 });
    }
    for (const c of clips) {
      if (!used.has(c.rel_path)) items.push({ kind: "blink", event: null, clip: c, ts: c.timestamp_unix || 0 });
    }
    items.sort((a, b) => b.ts - a.ts);
    return items;
  }

  _fmtTime(ts) {
    const d = new Date(ts * 1000);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  _fmtDate(ts) {
    return new Date(ts * 1000).toLocaleDateString([], { day: "2-digit", month: "short" });
  }

  _fmtDur(a, b) {
    const s = Math.max(0, Math.round((b || a) - a));
    const m = Math.floor(s / 60);
    return m ? `${m}:${String(s % 60).padStart(2, "0")}` : `${s}s`;
  }

  _esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _frigateBase() {
    return `/api/frigate/${encodeURIComponent(this._config.frigate_client_id)}/notifications/`;
  }

  _frigateRangeUrl(e) {
    const base = this._config.frigate_proxy_base;
    const pad = Number(this._config.pad_seconds) || 0;
    if (!base || !pad || !e || e.start_time == null || e.end_time == null) return null;
    const start = Math.floor(Number(e.start_time) - pad);
    const end = Math.ceil(Number(e.end_time) + pad);
    return `${base}?camera=${encodeURIComponent(e.camera)}&start=${start}&end=${end}`;
  }

  _thumbUrl(item) {
    if (item.kind === "blink") {
      return this._config.blink_url + "/thumbnail/" + encodeURI(item.clip.rel_path);
    }
    return this._frigateBase() + encodeURIComponent(item.event.id) + "/thumbnail.jpg";
  }

  _render() {
    if (!this._root) return;
    const grid = this._root.getElementById("grid");
    if (!grid) return;
    this._items_cache = this._items();
    const all = this._items_cache;
    const items = all.slice(0, this._shown);

    let html = "";
    if (this._error) html += `<div class="err">${this._esc(this._error)}</div>`;
    if (this._blinkErr) html += `<div class="warn">${this._esc(this._blinkErr)}</div>`;

    if (!items.length && !this._error) {
      html += `<div class="empty">No alerts yet</div>`;
    } else {
      html += items.map((it, i) => {
        const e = it.event, c = it.clip;
        const label = e ? (e.sub_label || e.label || "detection") : "Blink";
        const ts = it.ts;
        const dur = e ? this._fmtDur(e.start_time, e.end_time) : (c && c.size_bytes ? "" : "");
        const paired = it.kind === "pair";
        const when = `${this._fmtTime(ts)} · ${this._fmtDate(ts)}`;
        return `<div class="tile" data-idx="${i}">
          <img loading="lazy" src="${this._esc(this._thumbUrl(it))}" alt="${this._esc(label)}"
               onerror="this.style.display='none';this.nextElementSibling&&(this.nextElementSibling.style.display='flex')">
          <div class="ph" style="display:none">no thumbnail</div>
          <span class="chip label">${this._esc(label)}</span>
          ${paired ? `<span class="chip pair">＋ Blink</span>` : (it.kind === "blink" ? `<span class="chip pair" style="background:rgba(255,149,0,.9)">Blink only</span>` : "")}
          <span class="chip when">${this._esc(when)}</span>
          ${e && e.end_time ? `<span class="chip dur">${this._esc(dur)}</span>` : ""}
        </div>`;
      }).join("");
    }
    if (all.length > items.length) {
      html += `<button class="more">Load more (${all.length - items.length} more)</button>`;
    }
    grid.innerHTML = html;
    this._layout();
  }

  _openViewer(idx) {
    const it = this._items_cache && this._items_cache[idx];
    if (!it) return;
    const viewer = this._root.getElementById("viewer");
    const panel = this._root.getElementById("panel");
    const e = it.event, c = it.clip;
    const base = this._frigateBase();
    let h = `<button class="close" aria-label="Close">✕</button>`;
    if (e) {
      h += `<h3>${this._esc(e.label || "detection")}${e.sub_label ? " · " + this._esc(e.sub_label) : ""}</h3>`;
      h += `<div class="sub">${this._esc(e.camera)} · ${this._esc(this._fmtDate(e.start_time))} ${this._esc(this._fmtTime(e.start_time))} · ${this._esc(this._fmtDur(e.start_time, e.end_time))}</div>`;
      const id = encodeURIComponent(e.id);
      const rangeUrl = this._frigateRangeUrl(e);
      if (e.has_clip) {
        if (rangeUrl) {
          h += `<h4>Frigate clip · ${this._esc(this._fmtTime(e.start_time))} (${this._esc(this._config.pad_seconds)}s each side)</h4>`;
          h += `<video class="tl-video" controls autoplay playsinline data-eventclip="${base}${id}/clip.mp4" data-rangeurl="${this._esc(rangeUrl)}"></video>`;
          h += `<div class="tl" data-start="${Math.floor(e.start_time) - (Number(this._config.pad_seconds) || 0)}" data-end="${Math.ceil(e.end_time) + (Number(this._config.pad_seconds) || 0)}" data-evstart="${e.start_time}" data-evend="${e.end_time}">` +
               `<input class="tl-range" type="range" min="0" max="100" step="0.05" value="0" aria-label="Seek">` +
               `<div class="tl-label"></div></div>`;
        } else {
          h += `<h4>Frigate clip</h4><video controls autoplay playsinline src="${base}${id}/clip.mp4"></video>`;
        }
      } else {
        h += `<h4>Frigate snapshot</h4><img class="big" src="${base}${id}/snapshot.jpg" alt="">`;
      }
      if (c) {
        h += `<h4>Blink clip</h4><video controls playsinline src="${this._esc(this._config.blink_url + "/clip/" + encodeURI(c.rel_path))}"></video>`;
      }
    } else if (c) {
      h += `<h3>Blink clip</h3>`;
      h += `<div class="sub">${this._esc(c.camera)} · ${this._esc(this._fmtDate(c.timestamp_unix))} ${this._esc(this._fmtTime(c.timestamp_unix))}</div>`;
      h += `<video controls autoplay playsinline src="${this._esc(this._config.blink_url + "/clip/" + encodeURI(c.rel_path))}"></video>`;
    }
    panel.innerHTML = h;
    this._wireTimeline(panel);
    viewer.hidden = false;
    const vids = panel.querySelectorAll ? Array.from(panel.querySelectorAll("video")) : [];
    vids.forEach((v) => {
      v.addEventListener("play", () => {
        vids.forEach((o) => { if (o !== v && !o.paused) o.pause(); });
      });
    });
    if (vids.length) {
      const primary = vids[0];
      if (!(primary.dataset && primary.dataset.rangeurl)) {
        const pr = primary.play();
        if (pr && pr.catch) {
          pr.catch(() => {
            primary.muted = true;
            const pr2 = primary.play();
            if (pr2 && pr2.catch) pr2.catch(() => {});
          });
        }
      }
    }
  }

  _wireTimeline(panel) {
    const vid = panel.querySelector ? panel.querySelector("video.tl-video") : null;
    const tl = panel.querySelector ? panel.querySelector(".tl") : null;
    if (!vid || !tl) return;
    const range = tl.querySelector(".tl-range");
    const label = tl.querySelector(".tl-label");
    if (!range || !label) return;
    const ws = Number(tl.dataset.start), we = Number(tl.dataset.end);
    const es = Number(tl.dataset.evstart), ee = Number(tl.dataset.evend);
    const dur = Math.max(1, we - ws);
    const doc = tl.ownerDocument || document;
    const band = doc.createElement("div");
    band.className = "tl-band";
    band.style.left = `${((es - ws) / dur) * 100}%`;
    band.style.width = `${Math.max(0.5, ((ee - es) / dur) * 100)}%`;
    tl.insertBefore(band, range);
    const fmt = (s) => {
      const d = new Date(Number(s) * 1000);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    };
    const paint = () => {
      const t = vid.currentTime || 0;
      range.max = String(Math.max(1, Math.min(dur, vid.duration || dur)));
      range.value = String(Math.min(t, Number(range.max)));
      const inEvent = t >= (es - ws) && t <= (ee - ws);
      tl.classList.toggle("in-event", inEvent);
      label.textContent = `${fmt(ws + t)} · ${inEvent ? "event" : (t < es - ws ? "before" : "after")} · ${Math.max(0, Math.round(t - (es - ws)))}s from event start`;
    };
    vid.addEventListener("timeupdate", paint);
    range.addEventListener("input", () => { vid.currentTime = Number(range.value); });
    const fallback = () => {
      const clip = vid.dataset.eventclip;
      if (!clip || vid.dataset.fellback) return;
      vid.dataset.fellback = "1";
      vid.src = clip;
      tl.style.display = "none";
    };
    vid.addEventListener("error", fallback);
    vid.addEventListener("loadedmetadata", paint);
    vid.addEventListener("loadedmetadata", () => {
      const startAt = Math.max(0, es - ws);
      if (startAt > 0.2) vid.currentTime = Math.min(startAt, Math.max(0, (vid.duration || dur) - 0.5));
    }, { once: true });
    const rangeUrl = vid.dataset.rangeurl;
    if (rangeUrl) {
      (async () => {
        try {
          label.textContent = "Loading padded clip…";
          const resp = await fetch(rangeUrl, { cache: "no-store" });
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          let buf;
          if (resp.body && resp.body.getReader) {
            const chunks = [];
            let got = 0;
            const reader = resp.body.getReader();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              chunks.push(value);
              got += value.length;
              label.textContent = `Loading padded clip… ${(got / 1048576).toFixed(1)} MB`;
            }
            buf = new Blob(chunks, { type: "video/mp4" });
          } else {
            buf = new Blob([await resp.arrayBuffer()], { type: "video/mp4" });
          }
          try {
            const head = new Uint8Array(await buf.slice(0, 65536).arrayBuffer());
            let tag = "";
            for (let i = 0; i + 4 <= head.length; i++) {
              const c = String.fromCharCode(head[i], head[i + 1], head[i + 2], head[i + 3]);
              if (c === "hev1" || c === "hvc1") { tag = "hevc"; break; }
              if (c === "avc1" || c === "avcC") { tag = "h264"; break; }
            }
            if (tag === "hevc") {
              const probe = document.createElement("video");
              const can = !!(probe.canPlayType && probe.canPlayType('video/mp4; codecs="hev1.1.6.L150"'));
              if (!can) {
                label.textContent = "This browser can't decode HEVC (H.265) video — Firefox can't play Frigate clips. Open the Alerts page in Chrome, Edge or Safari.";
                tl.classList.add("no-codec");
                return;
              }
            }
          } catch (e) {}
          vid.src = URL.createObjectURL(buf);
          const pr = vid.play();
          if (pr && pr.catch) pr.catch(() => { vid.muted = true; vid.play().catch(() => {}); });
        } catch (err) {
          fallback();
        }
      })();
    }
  }

  _closeViewer() {
    const viewer = this._root && this._root.getElementById("viewer");
    const panel = this._root && this._root.getElementById("panel");
    if (viewer) viewer.hidden = true;
    if (panel) panel.innerHTML = "";
  }
}

if (!customElements.get("blink-alerts-card")) {
  customElements.define("blink-alerts-card", BlinkAlertsCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "blink-alerts-card",
  name: "Blink + Frigate Alerts",
  description: "Alert grid merging Frigate detections with matching Blink clips.",
  preview: false,
});
