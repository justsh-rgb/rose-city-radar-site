/* Rose City Radar: When and Where (12.13.2026).
   One choice of dates and one place, shared by the header search pill, the search screen, the day list,
   Explore and the map. Miles are straight-line, from the chosen town, ZIP or the phone's location to the
   venue's pin (the database, then js/geocode.js), or to the listing's town center when the venue has no pin
   (shown with "~"). Towns and ZIPs come from js/origins.js, so nothing typed leaves the browser. The choices
   live after the # in the page address (never sent to the server) and the last town or ZIP in this device's
   storage; a located position is never stored. */
(function () {
  "use strict";

  const RADII = [5, 10, 15, 25, null];          /* null = any distance */
  const PIN_GUARD_MI = 20;                       /* a venue pin this far from the listing's own town is a wrong match */
  const AREA_MI = 45;                            /* the town and ZIP list covers about this far around Tyler */
  const TYLER = { lat: 32.3513, lng: -95.3011 };
  const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DOW3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DOWL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const PRESET = { today: "Today", tomorrow: "Tomorrow", weekend: "This weekend", week: "This week" };

  const norm = s => (s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const venueKey = v => norm((v || "").split(" @ ")[0].split(/,\s*\d/)[0].split(",")[0]);
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const num = v => (v == null || v === "" ? NaN : +v);
  function miles(a, b) {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const pad = n => String(n).padStart(2, "0");
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = s => new Date(s + "T12:00:00");
  const addDays = (s, n) => { const d = dateOf(s); d.setDate(d.getDate() + n); return isoOf(d); };
  const md = s => { const [, m, d] = s.split("-"); return `${+m}.${+d}`; };
  const dLabel = s => `${DOW3[dateOf(s).getDay()]} ${md(s)}`;
  const farText = mi => `You're about ${Math.round(mi)} miles from Tyler. The radar covers about 35 miles around it, so Any distance shows the most.`;
  const fullLabel = s => { const [y, m, d] = s.split("-"); return `${DOW3[dateOf(s).getDay()]} ${m}.${d}.${y}`; };   /* "Mon 02.08.2027" */
  const ICON = {
    search: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    loc: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  };

  /* ctx: { today, weekend: [iso], singles (what the day list shows; .days = its days there), upcoming, activities, geocode, onChange(), openFinder(opts), closeFinder() } */
  function create(ctx) {
    const T = ctx.today;
    const PRESET_DAYS = {
      today: [T], tomorrow: [addDays(T, 1)],
      weekend: ctx.weekend && ctx.weekend.length ? ctx.weekend : [T],
      week: Array.from({ length: 7 }, (_, i) => addDays(T, i)),
    };
    const daysOf = e => e.days || [e.date];
    const HORIZON = ctx.singles.reduce((m, e) => daysOf(e).reduce((k, d) => (d > k ? d : k), m), T);

    /* ---------- places: towns, ZIPs, venue pins ---------- */
    const towns = (window.ORIGIN_TOWNS || []).map(t => ({ name: t[0], lat: t[1], lng: t[2], key: norm(t[0]), kind: "town" }));
    const townBy = {}; towns.forEach(t => { townBy[t.key] = t; });
    const zips = (window.ORIGIN_ZIPS || []).map(z => ({ name: z[0], lat: z[1], lng: z[2], key: z[0], kind: "zip" }));
    const nearestTown = p => { let best = null, bd = 1e9; for (const t of towns) { const d = miles(p, t); if (d < bd) { bd = d; best = t; } } return best; };
    zips.forEach(z => { const t = nearestTown(z); z.near = t ? t.name : ""; });
    const exact = {}, contain = [];
    (ctx.geocode || []).forEach(g => {
      [g.n].concat(g.a || []).forEach(n => { const k = norm(n); if (!k) return; if (!exact[k]) exact[k] = g; if (k.length >= 8) contain.push([k, g]); });
    });
    contain.sort((a, b) => b[0].length - a[0].length);
    function findPin(raw) {
      const k = venueKey(raw); if (!k) return null;
      if (exact[k]) return exact[k];
      const full = norm(raw);
      for (const [ck, g] of contain) if (full.indexOf(ck) >= 0) return g;
      return null;
    }
    const townOf = city => townBy[norm((city || "").split(",")[0])] || null;
    /* where a listing is: its venue's pin when it has one near its own town, else its town center */
    function ptOf(it) {
      if (it._pt !== undefined) return it._pt;
      const town = townOf(it.city);
      let p = null;
      const la = num(it.lat), ln = num(it.lng);
      if (isFinite(la) && isFinite(ln) && la !== 0) p = { lat: la, lng: ln, exact: true };
      else {
        const g = it.cadence === "venue" ? exact[norm(it.name)] : findPin(it.venue || it.address || "");
        if (g) p = { lat: g.lat, lng: g.lng, exact: true };
      }
      if (p && town && miles(p, town) > PIN_GUARD_MI) p = null;
      if (!p && town) p = { lat: town.lat, lng: town.lng, exact: false };
      if (p) p.town = town ? town.name : "";
      it._pt = p;
      return p;
    }

    /* ---------- state ---------- */
    const st = { when: null, where: null, radius: 10, sort: "closest", picking: false };
    let distKey = "";
    function dist(it) {
      if (!st.where) return null;
      const k = st.where.lat + "," + st.where.lng;
      if (it._dk === k) return it._d;
      const p = ptOf(it);
      it._dk = k; it._d = p ? miles(st.where, p) : null;
      return it._d;
    }
    const within = (it, r) => r == null || (dist(it) != null && dist(it) <= r + 1e-9);
    const inWhere = it => !st.where || within(it, st.radius);
    /* a single-day listing is in the window when its day is; a run of days when it overlaps */
    const inWhen = e => !st.when || (e.date <= st.when.to && (e.end_date || e.date) >= st.when.from);
    function days() {
      if (!st.when) return null;
      const out = []; for (let d = st.when.from; d <= st.when.to && out.length < 400; d = addDays(d, 1)) out.push(d);
      return out;
    }
    function whenLabel() {
      const w = st.when; if (!w) return "Any day";
      if (w.preset) return PRESET[w.preset];
      return w.from === w.to ? dLabel(w.from) : `${dLabel(w.from)}–${dLabel(w.to)}`;
    }
    function whenTitle() {
      const w = st.when; if (!w) return "";
      if (w.preset) return PRESET[w.preset];
      return w.from === w.to ? dLabel(w.from) : `${dLabel(w.from)} to ${dLabel(w.to)}`;
    }
    const placeName = () => (st.where ? (st.where.kind === "gps" ? "your location" : st.where.name) : "");
    const whereLabel = () => (st.where ? `${st.where.kind === "gps" ? "Your location" : st.where.name} · ${st.radius == null ? "any distance" : "within " + st.radius + " mi"}` : "Anywhere around Tyler");
    /* for headings: "near Bullard", "near you"; nothing at any distance (the list is only ordered by it) */
    const nearText = () => (!st.where || st.radius == null ? "" : st.where.kind === "gps" ? "near you" : `near ${st.where.name}`);
    /* for sentences: "today", "this weekend", "on Fri 12.18", "on Fri 12.18–Sun 12.20" */
    const whenPhrase = () => (!st.when ? "" : st.when.preset ? PRESET[st.when.preset].toLowerCase() : "on " + whenLabel());
    /* "6 mi", "~6 mi" (to the town center), "In Bullard", "Under 1 mi"; "" with no place chosen */
    function milesText(it) {
      if (!st.where) return "";
      const d = dist(it), p = ptOf(it);
      if (d == null || !p) return "";
      if (!p.exact && (d < 1 || (st.where.kind === "town" && p.town === st.where.name))) return `In ${p.town}`;
      if (d < 1) return "Under 1 mi";
      return `${p.exact ? "" : "~"}${Math.round(d)} mi`;
    }
    /* what "Show" leads to: with dates, what the day list shows on them; without, every
       upcoming listing (Explore) */
    const pool = () => (st.when ? ctx.singles.filter(e => daysOf(e).some(d => d >= st.when.from && d <= st.when.to)) : ctx.upcoming);
    const showCount = () => pool().filter(inWhere).length;

    /* ---------- address (#when=…&near=…&mi=…) and storage ---------- */
    function findOrigin(name) {
      const k = norm(name); if (!k) return null;
      return townBy[k] || zips.find(z => z.key === k) || null;
    }
    function readAddress() {
      let p;
      try { p = new URLSearchParams((location.hash || "").replace(/^#/, "")); } catch (e) { return false; }
      if (!p.has("when") && !p.has("near")) return false;
      const w = p.get("when") || "";
      if (PRESET[w]) setWhenPreset(w, true);
      else {
        const m = w.match(/^(\d{4}-\d{2}-\d{2})(?:~(\d{4}-\d{2}-\d{2}))?$/);
        if (m) {
          let from = m[1] < T ? T : m[1], to = m[2] && m[2] >= from ? m[2] : from;
          if (from <= HORIZON) st.when = { from, to: to > HORIZON ? HORIZON : to, preset: null };
        }
      }
      const o = findOrigin(p.get("near"));
      if (o) st.where = { name: o.name, lat: o.lat, lng: o.lng, kind: o.kind };
      const mi = p.get("mi");
      if (mi === "any") st.radius = null; else if (RADII.includes(+mi)) st.radius = +mi;
      return true;
    }
    function writeAddress() {
      const p = new URLSearchParams();
      if (st.when) p.set("when", st.when.preset || (st.when.from === st.when.to ? st.when.from : `${st.when.from}~${st.when.to}`));
      if (st.where && st.where.kind !== "gps") { p.set("near", st.where.name); p.set("mi", st.radius == null ? "any" : String(st.radius)); }
      const q = p.toString().replace(/%7E/gi, "~");
      const cur = (location.hash || "").replace(/^#/, "");
      const isState = /(^|&)(when|near)=/.test(cur);
      if (!q && !isState) return;                 /* leave a section anchor (#map) alone */
      try { history.replaceState(history.state, "", location.pathname + location.search + (q ? "#" + q : "")); } catch (e) {}
    }
    function remember() {
      try {
        if (st.where && st.where.kind !== "gps") localStorage.setItem("rcr.where", JSON.stringify({ near: st.where.name, mi: st.radius }));
        else localStorage.removeItem("rcr.where");
      } catch (e) {}
    }
    function recall() {
      try {
        const s = JSON.parse(localStorage.getItem("rcr.where") || "null"); if (!s) return;
        const o = findOrigin(s.near); if (!o) return;
        st.where = { name: o.name, lat: o.lat, lng: o.lng, kind: o.kind };
        if (s.mi === null || RADII.includes(s.mi)) st.radius = s.mi;
      } catch (e) {}
    }

    /* ---------- changes ---------- */
    const listeners = [];
    function changed(typing) {
      writeAddress(); remember(); paintPill(); paintMapChips();
      if (cardsEl) paintCards();
      paintWheres(typing); paintWhens();
      listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    }
    function setWhenPreset(name, quiet) {
      const d = PRESET_DAYS[name]; if (!d) return;
      st.when = { from: d[0], to: d[d.length - 1], preset: name }; st.picking = false;
      if (!quiet) changed();
    }
    function setWhenRange(from, to) { st.when = { from, to: to || from, preset: null }; changed(); }
    function clearWhen() { st.when = null; st.picking = false; changed(); }
    function setWhere(o, typing) {
      if (st.where && st.where.lat === o.lat && st.where.lng === o.lng && st.where.kind === o.kind) return;
      st.where = { name: o.name, lat: o.lat, lng: o.lng, kind: o.kind }; changed(typing);
    }
    function clearWhere() { st.where = null; changed(); }
    function setRadius(r) { st.radius = r; changed(); }
    /* the phone's or browser's location: the app hands its own (window.RCR_LOCATE, with the phone's permission
       prompt); the website asks the browser. Resolves with how far it is from Tyler; never stored. */
    function askPosition() {
      return window.RCR_LOCATE ? window.RCR_LOCATE() : new Promise((ok, no) => {
        if (!navigator.geolocation) { no(new Error("unsupported")); return; }
        navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), no,
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
      });
    }
    function locateMe() {
      return askPosition().then(p => { setWhere({ name: "Your location", lat: p.lat, lng: p.lng, kind: "gps" }); return { far: miles(TYLER, p) }; });
    }
    function clearAll() { st.when = null; st.where = null; st.picking = false; changed(); }

    /* ---------- header pill ---------- */
    const pill = document.getElementById("wwPill"), pillA = document.getElementById("wwPillA"),
      pillB = document.getElementById("wwPillB"), pillX = document.getElementById("wwPillX");
    function paintPill() {
      if (!pill) return;
      const on = !!(st.when || st.where);
      pillA.textContent = on ? whenLabel() : "Search events and places";
      pillB.textContent = on ? whereLabel() : "Any day · around Tyler";
      pill.classList.toggle("on", on);
      pillX.hidden = !on;
    }
    if (pillX) pillX.addEventListener("click", ev => { ev.stopPropagation(); clearAll(); });

    /* ---------- map chips (date and place, above the lane chips) ---------- */
    const mapChipsEl = document.getElementById("mapWW");
    function chipPair(where) {
      const w = st.when, p = st.where;
      return `<span class="chip ww-chip${w ? " on" : ""}"><button type="button" ${where === "map" ? 'data-ww-cal="map" aria-controls="mapDatePanel"' : `data-ww-open="when" data-ww-from="${where}"`}>${ICON.cal}<span>${esc(whenLabel())}</span></button>${w ? `<button type="button" class="x" data-ww-clear="when" aria-label="Clear the dates">${ICON.x}</button>` : ""}</span>`
        + `<span class="chip ww-chip${p ? " on" : ""}"><button type="button" data-ww-open="where" data-ww-from="${where}">${ICON.pin}<span>${esc(p ? `${p.kind === "gps" ? "Your location" : p.name} · ${st.radius == null ? "any distance" : st.radius + " mi"}` : "Anywhere around Tyler")}</span></button>${p ? `<button type="button" class="x" data-ww-clear="where" aria-label="Clear the place">${ICON.x}</button>` : ""}</span>`;
    }
    function paintMapChips() { if (mapChipsEl) mapChipsEl.innerHTML = chipPair("map"); }
    /* any [data-ww-open] / [data-ww-clear] on the page (map chips, Explore chips) */
    document.addEventListener("click", ev => {
      const c = ev.target.closest("[data-ww-clear]");
      if (c) { ev.preventDefault(); c.dataset.wwClear === "when" ? clearWhen() : clearWhere(); return; }
      const o = ev.target.closest("[data-ww-open]");
      if (o) { ev.preventDefault(); ctx.openFinder({ card: o.dataset.wwOpen, from: o.dataset.wwFrom || "" }); }
    });

    /* ---------- search screen: the When and Where cards, and the Show button ---------- */
    let cardsEl = null, footEl = null, openCard = "when", from = "", queryOn = false, cardsWhen = null;
    function radiusSeg() {
      const base = st.where ? pool() : null;
      return RADII.map(r => {
        const on = r === st.radius, n = base ? base.filter(it => within(it, r)).length : null;
        return `<button type="button" role="radio" aria-checked="${on}" class="${on ? "on" : ""}" data-radius="${r == null ? "any" : r}"><b>${r == null ? "Any" : r + " mi"}</b>${n == null ? "" : `<i>${n.toLocaleString()}</i>`}</button>`;
      }).join("");
    }
    function calHTML(month) {
      const [y, m] = month.split("-").map(Number);
      const first = new Date(y, m - 1, 1, 12), lead = (first.getDay() + 6) % 7, nDays = new Date(y, m, 0).getDate();
      const counts = {};
      for (const e of ctx.singles) for (const d of daysOf(e)) if (d.slice(0, 7) === month && inWhere(e)) counts[d] = (counts[d] || 0) + 1;
      const w = st.when, minM = T.slice(0, 7), maxM = HORIZON.slice(0, 7);
      let cells = "";
      for (let i = 0; i < lead; i++) cells += `<span class="ww-cd blank"></span>`;
      for (let d = 1; d <= nDays; d++) {
        const s = `${y}-${pad(m)}-${pad(d)}`, past = s < T, later = s > HORIZON, n = counts[s] || 0;
        const inR = w && s >= w.from && s <= w.to, isFrom = w && s === w.from, isTo = w && s === w.to;
        const cls = ["ww-cd", past ? "past" : "", later ? "later" : "", s === T ? "today" : "",
          inR ? "in" : "", isFrom ? "from" : "", isTo ? "to" : "", (lead + d - 1) % 7 === 0 ? "c0" : "", (lead + d - 1) % 7 === 6 ? "c6" : ""].filter(Boolean).join(" ");
        const label = `${DOWL[dateOf(s).getDay()]}, ${MON[m - 1]} ${d}` + (past ? ", past" : later ? ", not swept yet" : `, ${n} ${n === 1 ? "thing" : "things"}`);
        cells += past || later
          ? `<span class="${cls}" aria-label="${label}"><b>${d}</b></span>`
          : `<button type="button" class="${cls}" data-day="${s}" aria-label="${label}" aria-pressed="${!!inR}"><b>${d}</b>${n ? `<i>${n}</i>` : ""}</button>`;
      }
      return `<div class="ww-mo"><b>${MON[m - 1]} ${y}</b><span>
          <button type="button" data-mo="-1" aria-label="Previous month"${month <= minM ? " disabled" : ""}>${ICON.prev}</button>
          <button type="button" data-mo="1" aria-label="Next month"${month >= maxM ? " disabled" : ""}>${ICON.next}</button></span></div>
        <div class="ww-wk" aria-hidden="true"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
        <div class="ww-days">${cells}</div>`;
    }
    function quickHTML() {
      const p = st.when && st.when.preset;
      return ["today", "tomorrow", "weekend", "week"].map(k => `<button type="button" class="chip${p === k ? " on" : ""}" data-preset="${k}">${PRESET[k]}</button>`).join("")
        + `<button type="button" class="chip${st.when ? "" : " on"}" data-preset="any">Any day</button>`;
    }
    /* The When card's body: quick picks (where asked for), the month calendar and its note. Built in the search
       screen, beside the list's day buttons and above the map; every copy sets the same dates. */
    const whenBody = quick => `${quick ? '<div class="ww-quick"></div>' : ""}<div class="ww-cal"></div><p class="ww-note ww-cal-note"></p>`;
    const whenPainters = [];
    function paintWhens() { whenPainters.forEach(f => f()); }
    function wireWhen(root) {
      let month = (st.when ? st.when.from : T).slice(0, 7);
      const q = root.querySelector(".ww-quick"), cal = root.querySelector(".ww-cal"), note = root.querySelector(".ww-cal-note");
      root.addEventListener("click", ev => {
        const t = ev.target.closest("[data-preset],[data-day],[data-mo]");
        if (!t || !root.contains(t)) return;
        if (t.dataset.preset) {
          if (t.dataset.preset === "any") clearWhen();
          else { month = PRESET_DAYS[t.dataset.preset][0].slice(0, 7); setWhenPreset(t.dataset.preset); }
          return;
        }
        if (t.dataset.day) { pickDay(t.dataset.day); return; }
        if (t.dataset.mo) { const [y, m] = month.split("-").map(Number); month = isoOf(new Date(y, m - 1 + +t.dataset.mo, 1, 12)).slice(0, 7); paint(); }
      });
      function paint() {
        if (q) q.innerHTML = quickHTML();
        cal.innerHTML = calHTML(month);
        note.textContent = (st.picking ? "Tap another day to make it a range. " : "Tap a day, then a later day for a range. ")
          + `The small numbers are how many things are on each day${nearText() ? " " + nearText() : ""}. Listings run through ${fullLabel(HORIZON)}.`;
      }
      whenPainters.push(paint);
      paint();
      return { reset: () => { month = (st.when ? st.when.from : T).slice(0, 7); paint(); } };
    }
    /* a calendar on its own: beside the list's day buttons (no quick picks, the buttons are right there) and
       above the map (with them) */
    function mountWhen(host, quick) {
      host.innerHTML = `<section class="ww-card open ww-solo"><div class="ww-cb">${whenBody(quick)}</div></section>`;
      return wireWhen(host);
    }
    /* The Where card's body: built once in the search screen, and again wherever else the place is asked for
       ("Set up your radar"). Every copy sets the same stored place. */
    const NOTE_MILES = "Miles are straight-line. A ~ means the venue isn't pinned yet, so the miles run to the town center. Your location and what you type stay on this device.";
    const whereBody = note => `
            <button type="button" class="ww-loc">${ICON.loc}<span>Use my location</span></button>
            <p class="ww-or">or type a town or ZIP code</p>
            <div class="ww-inp"><input class="ww-place" type="text" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false"
              enterkeyhint="done" placeholder="Bullard, Lindale, 75703…" aria-label="Town or ZIP code">
              <button type="button" class="ww-clr" aria-label="Clear the place" hidden>${ICON.x}</button></div>
            <div class="ww-sug"></div>
            <p class="ww-msg" role="status"></p>
            <div class="ww-lbl">Within</div>
            <div class="ww-seg5" role="radiogroup" aria-label="Distance"></div>
            <p class="ww-note">${note}</p>`;
    const wherePainters = [];
    function paintWheres(typing) { wherePainters.forEach(f => f(typing)); }
    function wireWhere(root) {
      const input = root.querySelector(".ww-place"), sug = root.querySelector(".ww-sug"), msg = root.querySelector(".ww-msg"),
        loc = root.querySelector(".ww-loc"), clr = root.querySelector(".ww-clr"), seg = root.querySelector(".ww-seg5");
      root.addEventListener("click", ev => {
        const t = ev.target.closest("[data-radius],[data-pick],.ww-loc,.ww-clr");
        if (!t || !root.contains(t)) return;
        if (t.dataset.radius) { setRadius(t.dataset.radius === "any" ? null : +t.dataset.radius); return; }
        if (t.dataset.pick) { pickOrigin(t.dataset.pick); return; }
        if (t === clr) { input.value = ""; sug.innerHTML = ""; msg.textContent = ""; clearWhere(); input.focus(); return; }
        if (t === loc) locate();
      });
      /* Typing a town or ZIP sets it: an exact name sets it as typed; otherwise the first suggestion (shown
         highlighted, like autofill) is what Enter, leaving the box, Next and Show take. */
      input.addEventListener("input", () => { paintSug(input.value); const o = exactOrigin(input.value); if (o) setWhere(o, true); });
      input.addEventListener("focus", () => { if (st.where && st.where.kind !== "gps") input.select(); });
      input.addEventListener("keydown", ev => {
        if (ev.key !== "Enter") return;
        ev.preventDefault();
        if (commit(true)) input.blur();
      });
      input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) commit(false); }, 0));
      /* a press on a suggestion picks it before the box loses focus, so the tap is never lost */
      sug.addEventListener("pointerdown", ev => { const b = ev.target.closest("[data-pick]"); if (b) { ev.preventDefault(); pickOrigin(b.dataset.pick); } });
      const typed = () => norm(input.value);
      const current = () => (st.where && st.where.kind !== "gps" ? norm(st.where.name) : "");
      function exactOrigin(q) { const k = norm(q); return k ? (townBy[k] || zips.find(z => z.key === k) || null) : null; }
      function matchesFor(q) {
        const k = norm(q); if (!k) return [];
        if (/^\d+$/.test(k)) return zips.filter(z => z.key.startsWith(k));
        return towns.filter(t => t.key.startsWith(k)).concat(towns.filter(t => !t.key.startsWith(k) && t.key.indexOf(k) >= 0));
      }
      /* take what was typed: true when the place is set (or nothing was typed), false when it matches no town or ZIP */
      function commit(loud) {
        const k = typed();
        if (!k || k === current()) { sug.innerHTML = ""; return true; }
        const o = exactOrigin(k) || matchesFor(k)[0];
        if (o) { pickOrigin((o.kind === "zip" ? "z:" : "t:") + o.name); return true; }
        paintSug(input.value, true);
        if (loud) input.focus();
        return false;
      }
      function pickOrigin(key) {
        const [kind, name] = [key.slice(0, 1), key.slice(2)];
        const o = kind === "z" ? zips.find(z => z.key === name) : townBy[norm(name)];
        if (!o) return;
        input.value = o.name; sug.innerHTML = ""; msg.textContent = ""; input.blur();
        setWhere(o);
      }
      function paintSug(q, enter) {
        const k = norm(q); msg.textContent = "";
        if (!k) { sug.innerHTML = ""; return; }
        const list = matchesFor(q).slice(0, 6);
        sug.innerHTML = list.map((o, i) => `<button type="button" class="ww-sg${i === 0 ? " first" : ""}" data-pick="${o.kind === "zip" ? "z" : "t"}:${esc(o.name)}">${ICON.pin}<b>${esc(o.name)}</b><span>${o.kind === "zip" ? "ZIP near " + esc(o.near) : Math.round(miles(TYLER, o)) < 2 ? "town" : Math.round(miles(TYLER, o)) + " mi from Tyler"}</span></button>`).join("");
        if (!list.length && (enter || k.length >= 3 || /^\d{5}$/.test(k)))
          msg.textContent = /^\d+$/.test(k) ? "That ZIP code isn't in the area the radar covers, about 45 miles around Tyler." : "No town by that name within about 45 miles of Tyler. Check the spelling, or try a ZIP code.";
      }
      function locate() {
        loc.querySelector("span").textContent = "Finding you…"; loc.disabled = true; msg.textContent = "";
        locateMe().then(r => {
          loc.disabled = false; input.value = ""; sug.innerHTML = ""; paintWheres();
          if (r.far > AREA_MI) msg.textContent = farText(r.far);
        }, err => {
          loc.disabled = false; paintWheres();
          msg.textContent = err && err.code === 1
            ? (window.RCR_LOCATE ? "Location is off for Rose City Radar. Turn it on in Settings, or type a town or ZIP code."
              : "Location is turned off for this site. Allow it in your browser's settings, or type a town or ZIP code.")
            : "Couldn't find your location just now. Try again, or type a town or ZIP code.";
        });
      }
      const paint = typing => {
        const gps = !!(st.where && st.where.kind === "gps");
        if (!loc.disabled) loc.querySelector("span").textContent = gps ? "Using your location" : "Use my location";
        loc.classList.toggle("on", gps);
        if (document.activeElement !== input && !typing) input.value = st.where && !gps ? st.where.name : "";
        clr.hidden = !(st.where && !gps);
        seg.innerHTML = radiusSeg();
      };
      wherePainters.push(paint);
      paint();
      return { focus: () => input.focus(), commit: () => commit(true) };
    }
    /* a Where card on its own, for "Set up your radar" */
    function mountWhere(host, note) {
      host.innerHTML = `<section class="ww-card open ww-solo"><div class="ww-cb">${whereBody(note || NOTE_MILES)}</div></section>`;
      return wireWhere(host);
    }
    let cardsWhere = null;
    function buildCards(host, foot) {
      cardsEl = host; footEl = foot;
      host.innerHTML = `
        <section class="ww-card" data-card="when">
          <button type="button" class="ww-ch" data-toggle="when" aria-expanded="false"><span>When</span><em id="wwWhenEm"></em></button>
          <div class="ww-cb">${whenBody(true)}</div>
        </section>
        <section class="ww-card" data-card="where">
          <button type="button" class="ww-ch" data-toggle="where" aria-expanded="false"><span>Where</span><em id="wwWhereEm"></em></button>
          <div class="ww-cb">${whereBody(NOTE_MILES)}</div>
        </section>`;
      foot.innerHTML = `<div class="wrap ww-foot-in"><button type="button" class="ww-clear" id="wwClear">Clear all</button><button type="button" class="ww-go" id="wwGo"></button></div>`;
      foot.hidden = false;
      cardsWhere = wireWhere(host.querySelector('[data-card="where"]'));
      cardsWhen = wireWhen(host.querySelector('[data-card="when"]'));
      host.addEventListener("click", ev => {
        const t = ev.target.closest("[data-toggle]");
        if (t) { openCard = openCard === t.dataset.toggle ? null : t.dataset.toggle; paintCards(); }
      });
      foot.addEventListener("click", ev => {
        if (ev.target.closest("#wwClear")) { host.querySelectorAll(".ww-sug,.ww-msg").forEach(x => { x.textContent = ""; }); clearAll(); return; }
        if (ev.target.closest("#wwGo")) {
          if (cardsWhere && !cardsWhere.commit()) { openCard = "where"; paintCards(); return; }
          ctx.closeFinder();
          const target = from === "map" ? "map" : st.when ? "weekend" : "explore";
          if (target === "explore" && ctx.showAll) ctx.showAll();
          const el = document.getElementById(target); if (el) el.scrollIntoView({ behavior: ctx.reduced ? "auto" : "smooth" });
        }
      });
      paintCards();
    }
    function pickDay(s) {
      const w = st.when;
      if (st.picking && w && s > w.from) { st.picking = false; setWhenRange(w.from, s); return; }
      if (st.picking && w && s === w.from) { st.picking = false; setWhenRange(s, s); return; }
      st.picking = true; setWhenRange(s, s);
    }
    function paintCards() {
      if (!cardsEl) return;
      cardsEl.querySelectorAll(".ww-card").forEach(c => {
        const open = c.dataset.card === openCard;
        c.classList.toggle("open", open);
        c.querySelector(".ww-ch").setAttribute("aria-expanded", open);
      });
      const we = cardsEl.querySelector("#wwWhenEm"), wh = cardsEl.querySelector("#wwWhereEm");
      we.textContent = whenLabel(); we.classList.toggle("set", !!st.when);
      wh.textContent = whereLabel(); wh.classList.toggle("set", !!st.where);
      const n = showCount(), go = footEl.querySelector("#wwGo");
      go.disabled = !n;
      go.textContent = from === "map" ? "Show on the map" : n ? `Show ${n.toLocaleString()} ${n === 1 ? "thing" : "things"}` : (st.where ? "Nothing that close. Try a wider distance" : "Nothing on those days");
      footEl.querySelector("#wwClear").disabled = !(st.when || st.where);
    }
    function openCards(opts) {
      opts = opts || {};
      from = opts.from || "";
      if (opts.card) openCard = opts.card;
      else if (!openCard) openCard = "when";
      if (cardsWhen) cardsWhen.reset();
      paintCards();
      if (opts.card === "where" && !st.where && cardsWhere) setTimeout(() => cardsWhere.focus(), 60);
    }
    /* typing a search collapses the cards so the results show; clearing it brings the last one back */
    function setQueryMode(on) {
      if (on === queryOn || !cardsEl) return;
      queryOn = on;
      if (on) openCard = null;
      cardsEl.classList.toggle("q", on);
      footEl.hidden = on;
      paintCards();
    }

    /* ---------- start ---------- */
    if (!readAddress()) recall();
    paintPill(); paintMapChips();

    return {
      state: st, days, inWhen, inWhere, dist, ptOf, milesText, whenLabel, whenTitle, whenPhrase, whereLabel, nearText, placeName,
      chipPair, showCount, setWhenPreset, setWhenRange, clearWhen, clearWhere, clearAll, setRadius, locateMe, farText, areaMiles: AREA_MI,
      setSort: s => { st.sort = s; listeners.forEach(f => f()); },
      onChange: f => listeners.push(f), writeAddress,
      buildCards, openCards, setQueryMode, mountWhere, mountWhen, radii: RADII, horizonLabel: () => fullLabel(HORIZON), inPool: it => inWhere(it),
      scope: () => ({ inWhen: st.when ? inWhen : null, origin: st.where ? { lat: st.where.lat, lng: st.where.lng, name: st.where.kind === "gps" ? "You" : st.where.name } : null, radius: st.where ? st.radius : null }),
    };
  }

  window.RCR_WW = { create, miles };
})();
