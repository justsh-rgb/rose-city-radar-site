/* Rose City Radar: Set up your radar (12.13.2026).
   A few quick questions, no account and no password: who's coming, where you start from (the same stored place
   as the search), what you're into, and, when there is a way to send it, how it reaches you. The answers stay on
   this device. "For you" keeps the listings that match a liked interest or who's coming along, and never one with
   a hidden interest. Each listing's interests come from js/interests.js (read from the listing itself); a name not
   tagged yet gets a careful guess from its words, so nothing new is left out. */
(function () {
  "use strict";

  const KEY = "rcr.mine";
  const WHO = [
    ["me", "Just me", "Classes, shows, a night out on my own"],
    ["partner", "My partner", "Date nights, dinner, live music"],
    ["family", "Family with kids", "Kid-friendly first, matched to ages"],
    ["friends", "Friends", "Trivia, festivals, nights out"],
    ["team", "Coworkers or my team", "Networking, team outings, lunch-and-learns"],
  ];
  const AGES = [["k0", "Under 5"], ["k5", "5 to 12"], ["k13", "Teens"]];
  const WHO_TAG = { partner: ["date", "Date night"], friends: ["friends", "Friends"], team: ["team", "Team"] };
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const ICON = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    tick: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    nope: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg>',
  };

  /* A careful guess for a name not tagged yet: whole words only, nothing that a plain word could trip
     ("lights" alone is not a holiday, "play" alone is not a show). */
  const ROUGH = [
    ["holiday", /\b(christmas|santa|grinch|hanukkah|new year'?s|nye|easter|halloween|valentine|thanksgiving|nutcracker|ugly sweater|tree lighting|trail of lights|holiday (?:lights|market|party|concert|show|festival))\b/i],
    ["fitness", /\b(yoga|pilates|zumba|boot ?camp|workout|run club|spin class|tai chi|fitness class)\b/i],
    ["sports", /\b(basketball|football|baseball|softball|soccer|volleyball|hockey|rodeo|tournament|golf|tennis|pickleball|5k|10k|half marathon)\b/i],
    ["kids", /\b(storytime|story time|toddlers?|preschool|kids'? (?:camp|class|craft|club|night)|teen night|youth (?:camp|night))\b/i],
    ["nightlife", /\b(trivia|karaoke|open mic|happy hour|dance night|bar crawl|line dancing)\b/i],
    ["outdoors", /\b(hike|hiking|trails?|state park|nature walk|birding|kayak|fishing|arboretum|garden tour)\b/i],
    ["stage", /\b(theat(?:re|er)|musical|ballet|recital|comedy show|stand-up|improv|magic show|circus|opera)\b/i],
    ["music", /\b(live music|concert|band|symphony|orchestra|choir|jazz|bluegrass|singer|songwriter|acoustic)\b/i],
    ["books", /\b(library|book club|author|poetry|writing group|writers)\b/i],
    ["faith", /\b(church|worship|bible study|prayer|gospel|mass)\b/i],
    ["classes", /\b(class|workshop|lesson|seminar|course|paint and sip|paint & sip)\b/i],
    ["food", /\b(wine|winery|brewery|beer|tasting|dinner|brunch|cook-?off|food truck|bbq|barbecue|cocktail)\b/i],
    ["markets", /\b(market|festival|fair|trade days|bazaar|vendors?|craft show|parade|expo)\b/i],
    ["arts", /\b(museum|gallery|exhibit|art walk|film|movie|screening)\b/i],
    ["business", /\b(chamber|networking|ribbon cutting|business|career fair|job fair|professional)\b/i],
  ];

  /* ctx: { WW, normName, upcoming, onChange(), reduced, howItems() } */
  function create(ctx) {
    const LIST = window.INTEREST_LIST || ROUGH.map(r => [r[0], r[0]]);
    const LABEL = {}; LIST.forEach(([id, l]) => { LABEL[id] = l; });
    const FOR = window.INTEREST_FOR || {};
    function tagsOf(it) {
      if (it._tg) return it._tg;
      const raw = FOR[ctx.normName(it.name)];
      let i, a;
      if (raw != null) { const [ii, aa] = raw.split("|"); i = ii ? ii.split(",") : []; a = aa ? aa.split(",") : []; }
      else {
        const hay = `${it.name} ${(it.description || "").slice(0, 200)}`;
        i = ROUGH.filter(r => r[1].test(hay)).map(r => r[0]).slice(0, 3);
        const lanes = it.categories || [];
        a = lanes.includes("kids") || lanes.includes("family") ? ["family"] : [];
        if (/\b(21\+|adults only|21 and up)\b/i.test(hay)) a = ["adult"];
      }
      return (it._tg = { i, a });
    }

    /* ---------- answers, kept on this device ---------- */
    const st = { done: false, dismissed: false, who: [], ages: [], like: [], hide: [], view: "you" };
    try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

    /* ---------- For you ---------- */
    const on = () => st.done && st.view === "you";
    const onlyFamily = () => st.who.length === 1 && st.who[0] === "family";
    function why(it) {
      const t = tagsOf(it);
      if (t.i.some(x => st.hide.includes(x))) return null;
      if (onlyFamily() && t.a.includes("adult")) return null;
      const likes = t.i.filter(x => st.like.includes(x)).map(x => LABEL[x]);
      const aud = [];
      if (st.who.includes("family") && t.a.includes("family") && (!st.ages.length || st.ages.some(g => t.a.includes(g)))) aud.push("Family");
      st.who.forEach(w => { if (WHO_TAG[w] && t.a.includes(WHO_TAG[w][0])) aud.push(WHO_TAG[w][1]); });
      const asked = st.like.length || st.who.some(w => w !== "me");
      if (asked && !likes.length && !aud.length) return null;
      return likes.slice(0, 2).concat(aud.slice(0, 2));
    }
    const forYou = it => why(it) !== null;
    const whyText = it => { const w = why(it); return w && w.length ? "Matches: " + w.join(" · ") : ""; };

    /* ---------- the invite card on the list ---------- */
    const invite = document.getElementById("mrInvite");
    function paintInvite() {
      if (!invite) return;
      invite.hidden = st.done || st.dismissed;
    }
    if (invite) {
      invite.innerHTML = `<h3 class="mr-iv-h">Make the radar yours.</h3>
        <p>A few quick questions: who's coming, where you start from and what you're into. No account, no password.</p>
        <div class="mr-iv-b"><button type="button" class="btn btn-primary" data-mr="open">Set it up</button><button type="button" class="mr-later" data-mr="later">Not now</button></div>`;
      invite.addEventListener("click", ev => {
        const b = ev.target.closest("[data-mr]"); if (!b) return;
        if (b.dataset.mr === "open") open();
        else { st.dismissed = true; save(); paintInvite(); }
      });
    }

    /* ---------- the setup screens ---------- */
    let el = null, steps = [], at = 0, where = null;
    function build() {
      el = document.createElement("div");
      el.className = "mr"; el.hidden = true;
      el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Set up your radar");
      el.innerHTML = `<div class="mr-top"><div class="wrap mr-top-in"><button type="button" class="mr-ib" data-go="back"></button>
          <span class="mr-of"></span><button type="button" class="mr-skip" data-go="skip">Skip</button></div><span class="mr-bar"></span></div>
        <div class="mr-body"><div class="wrap mr-in"></div></div>
        <div class="mr-foot"><div class="wrap mr-foot-in"><button type="button" class="mr-go" data-go="next">Next</button></div></div>`;
      document.body.appendChild(el);
      el.addEventListener("click", ev => {
        const g = ev.target.closest("[data-go]");
        if (g) {
          if (g.dataset.go === "back") { if (at === 0) close(true); else show(at - 1); return; }
          /* Next takes a town typed on the place step; with no match it stays and says so */
          if (g.dataset.go === "next" && steps[at] === "where" && where && !where.commit()) return;
          if (at === steps.length - 1) finish(); else show(at + 1);
          return;
        }
        const w = ev.target.closest("[data-who]");
        if (w) { const id = w.dataset.who; st.who = st.who.includes(id) ? st.who.filter(x => x !== id) : st.who.concat(id); save(); paintWho(); return; }
        const a = ev.target.closest("[data-age]");
        if (a) { const id = a.dataset.age; st.ages = st.ages.includes(id) ? st.ages.filter(x => x !== id) : st.ages.concat(id); save(); paintWho(); return; }
        const b = ev.target.closest("[data-int]");
        if (b) {   /* tap once to like, again to hide, again to clear */
          const id = b.dataset.int;
          if (st.like.includes(id)) { st.like = st.like.filter(x => x !== id); st.hide = st.hide.concat(id); }
          else if (st.hide.includes(id)) st.hide = st.hide.filter(x => x !== id);
          else st.like = st.like.concat(id);
          save(); paintInto(); return;
        }
        const h = ev.target.closest("[data-how]");
        if (h) { const item = ctx.howItems()[+h.dataset.how]; if (item && item.set) item.get().then(v => item.set(!v)).then(paintHow); }
      });
      document.addEventListener("keydown", ev => { if (ev.key === "Escape" && el && !el.hidden) close(true); });
    }
    const body = () => el.querySelector(".mr-in");
    function show(i) {
      at = i;
      const step = steps[i], last = i === steps.length - 1;
      el.querySelector(".mr-of").textContent = `${i + 1} of ${steps.length}`;
      el.querySelector(".mr-bar").style.width = `${(i + 1) / steps.length * 100}%`;
      const ib = el.querySelector(".mr-ib");
      ib.innerHTML = i === 0 ? ICON.x : ICON.back; ib.setAttribute("aria-label", i === 0 ? "Close" : "Back");
      el.querySelector(".mr-skip").textContent = last ? "Skip" : "Skip";
      el.querySelector(".mr-go").textContent = last ? "Show my radar" : "Next";
      el.querySelector(".mr-body").scrollTop = 0;
      if (step === "who") {
        body().innerHTML = `<h2 class="mr-h">Who's coming along?</h2><p class="mr-lede">Pick all that fit. You can change it any time.</p>
          <div class="mr-opts" id="mrWho"></div><p class="mr-note">Ages only, never names or birthdays.</p>`;
        paintWho();
      } else if (step === "where") {
        body().innerHTML = `<h2 class="mr-h">Where do you start from?</h2><p class="mr-lede">Home, work, wherever you head out from. Miles on every listing run from here.</p><div id="mrWhere"></div>`;
        where = ctx.WW.mountWhere(body().querySelector("#mrWhere"),
          `The small numbers count everything coming up through ${ctx.WW.horizonLabel()}. Your location and what you type stay on this device.`);
      } else if (step === "into") {
        body().innerHTML = `<h2 class="mr-h">What are you into?</h2><p class="mr-lede">Tap once to like, again to hide. Skip it and you see everything.</p>
          <div class="mr-bubs" id="mrBubs"></div><div class="mr-key" id="mrKey"></div><p class="mr-note" id="mrIntoNote"></p>`;
        paintInto();
      } else if (step === "how") {
        body().innerHTML = `<h2 class="mr-h">How should it reach you?</h2><p class="mr-lede">Pick any. Your radar works here either way.</p>
          <div class="mr-opts" id="mrHow"></div><p class="mr-note">No account, no password. Your answers stay on this device.${ctx.howItems().some(x => x.email) ? " Your email goes only to the Friday Radar, and every issue has an unsubscribe link." : ""}</p>`;
        paintHow();
      }
    }
    /* a tap redraws the choices: keep the keyboard on the one just pressed */
    function keepFocus(host, draw) {
      const a = document.activeElement, sel = a && host.contains(a) ? ["data-who", "data-age", "data-int"].map(k => a.getAttribute(k) && `[${k}="${a.getAttribute(k)}"]`).find(Boolean) : null;
      draw();
      if (sel) { const b = host.querySelector(sel); if (b) b.focus(); }
    }
    function paintWho() {
      const host = el.querySelector("#mrWho"); if (!host) return;
      keepFocus(host, () => drawWho(host));
    }
    function drawWho(host) {
      host.innerHTML = WHO.map(([id, t, d]) => {
        const sel = st.who.includes(id);
        const ages = id === "family" && sel ? `<div class="mr-ages"><div class="mr-lbl">Kids' ages</div><div class="mr-agec">${AGES.map(([g, l]) =>
          `<button type="button" class="chip${st.ages.includes(g) ? " on" : ""}" data-age="${g}" aria-pressed="${st.ages.includes(g)}">${l}</button>`).join("")}</div></div>` : "";
        return `<div class="mr-opt${sel ? " on" : ""}"><button type="button" class="mr-opt-b" data-who="${id}" aria-pressed="${sel}"><span class="mr-ot"><b>${t}</b><i>${d}</i></span><span class="mr-tk">${sel ? ICON.tick : ""}</span></button>${ages}</div>`;
      }).join("");
    }
    function paintInto() {
      const host = el.querySelector("#mrBubs"); if (!host) return;
      keepFocus(host, () => drawInto(host));
    }
    function drawInto(host) {
      const pool = ctx.upcoming.filter(ctx.WW.inPool);
      const count = {}; LIST.forEach(([id]) => { count[id] = 0; });
      pool.forEach(it => tagsOf(it).i.forEach(x => { if (x in count) count[x]++; }));
      host.innerHTML = LIST.slice().sort((a, b) => count[b[0]] - count[a[0]]).map(([id, l]) => {
        const s = st.like.includes(id) ? "like" : st.hide.includes(id) ? "hide" : "";
        const said = s === "like" ? ", liked" : s === "hide" ? ", hidden" : "";
        return `<button type="button" class="mr-bub ${s}" data-int="${id}" aria-label="${esc(l)}${said}, ${count[id]} coming up">${s === "like" ? ICON.tick : s === "hide" ? ICON.nope : ""}${esc(l)}<i>${count[id].toLocaleString()}</i></button>`;
      }).join("");
      el.querySelector("#mrKey").innerHTML = (st.like.length ? `<div><span class="mr-bub like sm">${ICON.tick}Liked ${st.like.length}</span><span>show in For you</span></div>` : "")
        + (st.hide.length ? `<div><span class="mr-bub hide sm">${ICON.nope}Hidden ${st.hide.length}</span><span>never show in For you</span></div>` : "");
      const W = ctx.WW, w = W.state.where;
      el.querySelector("#mrIntoNote").textContent = `Numbers are things coming up${w && W.state.radius != null ? ` within ${W.state.radius} mi of ${w.kind === "gps" ? "you" : w.name}` : " around Tyler"}.`;
    }
    function paintHow() {
      const host = el.querySelector("#mrHow"); if (!host) return;
      const items = ctx.howItems();
      Promise.all(items.map(x => (x.get ? x.get() : Promise.resolve(null)))).then(vals => {
        host.innerHTML = items.map((x, i) => `<div class="mr-opt how"><span class="mr-ot"><b>${esc(x.title)}</b><i>${esc(x.desc)}</i></span>`
          + (x.mount ? `<div class="mr-embed" data-mount="${i}"></div>`
            + `<a class="mr-alt" href="${esc(x.href)}" target="_blank" rel="noopener">Or open the signup page</a>`
          : x.href ? `<a class="mr-out" href="${esc(x.href)}" target="_blank" rel="noopener">${esc(x.label || "Open")}</a>`
            : `<button type="button" class="mr-sw${vals[i] ? " on" : ""}" role="switch" aria-checked="${!!vals[i]}" aria-label="${esc(x.title)}" data-how="${i}"></button>`) + `</div>`).join("");
        host.querySelectorAll("[data-mount]").forEach(d => items[+d.dataset.mount].mount(d));   /* the newsletter's own form */
      });
    }
    function open() {
      if (!el) build();
      steps = ["who", "where", "into"].concat(ctx.howItems().length ? ["how"] : []);
      el.hidden = false; document.body.classList.add("mr-open");
      show(0);
    }
    function close(early) {
      if (!el) return;
      el.hidden = true; document.body.classList.remove("mr-open");
      if (early && !st.done) { st.dismissed = true; save(); paintInvite(); }
      if (early && st.done) ctx.onChange();   /* answers changed and closed: the list follows them */
    }
    function finish() {
      st.done = true; st.view = "you"; save();
      close(false); paintInvite(); ctx.onChange();
      const t = document.getElementById("weekend"); if (t) t.scrollIntoView({ behavior: ctx.reduced ? "auto" : "smooth" });
    }
    paintInvite();

    return {
      state: st, on, forYou, whyText, tagsOf, open, label: id => LABEL[id],
      setView: v => { st.view = v; save(); ctx.onChange(); },
      fresh: () => !st.done && !st.dismissed,
    };
  }

  window.RCR_MINE = { create };
})();
