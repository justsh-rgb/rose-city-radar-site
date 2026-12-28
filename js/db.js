// Rose City Radar — data layer (Block 3).
// If config.js carries a Supabase URL + anon key, the page reads live rows through the
// PostgREST API (row-level security decides what the anon key may see: published rows only).
// If config.js is blank, it loads the bundled js/*.js files, so the static site keeps working
// before the database exists. Either way it sets the same globals the page was written
// against (CITY, ACTIVITIES, EVENTS, EVENTS_HARVESTED, SOURCES) and then calls window.RCR_BOOT().
(function () {
  "use strict";
  // A listing's button says what it opens: the event's own page, or the community calendar it was posted on.
  var CALENDARS = /(^|\.)(time\.ly|eguidemagazine\.com|tockify\.com|allevents\.in|bandsintown\.com|events\.kvne\.com)$/;
  window.linkLabel = function (url) {
    var host = ""; try { host = new URL(url).hostname; } catch (e) {}
    return CALENDARS.test(host) ? "Event listing" : "Official page";
  };
  // A listing's own address. tools/build_pages.py makes a page for each one under the same name, so the two must agree.
  var plain = function (s) {
    return (s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['\u2019]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  };
  var SITE = "https://rosecityradar.com/";
  window.listingSlug = function (it) { return it.date ? it.date + "-" + plain(it.name) : plain(it.name); };
  window.listingPage = function (it) { return (it.date ? "e/" : "p/") + window.listingSlug(it) + ".html"; };
  // Works for every listing, also one loaded after the pages were last made: the site opens on it.
  window.listingLink = function (it) { return SITE + "?" + (it.date ? "e" : "p") + "=" + encodeURIComponent(window.listingSlug(it)); };
  window.listingSite = SITE;
  var LIVE = typeof SUPABASE_URL === "string" && SUPABASE_URL && typeof SUPABASE_ANON_KEY === "string" && SUPABASE_ANON_KEY;
  var FILES = ["js/data.js", "js/events.js"];                              // the backup list, read only when the database can't be
  var SHARED = ["js/universe.js", "js/themes.js", "js/places.js"];
  var OPTIONAL = ["js/geocode.js", "js/assign.js", "js/origins.js", "js/whenwhere.js", "js/interests.js", "js/myradar.js"]; // map pins; one-picture-per-card list (11.24.2026); town and ZIP centers, dates and place, interests and Set up your radar (12.13.2026)

  function loadScript(src, again) {
    return new Promise(function (ok, fail) {
      var s = document.createElement("script");
      s.async = false;                         // fetched side by side, run in the order asked for
      s.src = src; s.onload = ok;
      s.onerror = function () {                // a dropped connection gets one more try
        if (again) fail(new Error("failed to load " + src)); else loadScript(src, true).then(ok, fail);
      };
      document.head.appendChild(s);
    });
  }

  function rest(path) {
    // Paged read: PostgREST returns at most 1,000 rows per request.
    var all = [];
    function page(start) {
      return fetch(SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + path, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY,
                   Range: start + "-" + (start + 999), "Range-Unit": "items" }
      }).then(function (r) {
        if (!r.ok) throw new Error(path + " -> HTTP " + r.status);
        return r.json();
      }).then(function (rows) {
        all = all.concat(rows);
        return rows.length < 1000 ? all : page(start + 1000);
      });
    }
    return page(0);
  }

  // 12.06.2026: keep the zeros (12.06.2026, not 12.6.2026); a timestamp is shown as Tyler's date, not UTC's
  var mdy = function (s) { if (!s) return ""; var d = s.slice(0, 10);
    if (s.length > 10) { var t = new Date(s); if (!isNaN(t)) d = t.toLocaleDateString("en-CA", { timeZone: "America/Chicago" }); }
    var p = d.split("-"); return p[1] + "." + p[2] + "." + p[0]; };

  function fromSupabase() {
    return Promise.all([
      rest("cities?select=*&active=is.true"),
      rest("activities?select=*&status=eq.published&order=name"),
      rest("v_upcoming_events?select=*&order=starts_on"),
      rest("sources?select=*&order=name")
    ]).then(function (res) {
      var city = res[0][0] || { name: "Tyler", state: "TX", radius_miles: 35 };
      var latest = res[2].reduce(function (m, e) { return e.updated_at > m ? e.updated_at : m; }, "");
      window.CITY = { name: city.name + ", " + city.state, radius: city.radius_miles, compiled: mdy(latest), id: city.id };
      window.CITIES = res[0].map(function (c) {
        return { id: c.id, name: c.name + ", " + c.state, lat: +c.lat, lng: +c.lng, radius: c.radius_miles };
      });
      window.ACTIVITIES = res[1].map(function (a) {
        return { id: a.id, name: a.name, categories: a.categories || [], description: a.description || "", city: a.town || "",
                 distance_miles: a.distance_miles == null ? null : +a.distance_miles, cost: a.cost || "", cadence: a.cadence || "",
                 schedule: a.schedule_text || "", ages: a.ages || "", url: a.url || "", tags: a.tags || [], source: a.source_id || "" };
      });
      window.EVENTS = res[2].map(function (e) {
        return { id: e.id, name: e.name, date: e.starts_on, end_date: e.ends_on || undefined, time: e.time_text || "",
                 venue: e.venue_name || e.venue_text || "", city: e.town || "", distance_miles: e.distance_miles == null ? null : +e.distance_miles,
                 categories: e.categories || [], cost: e.cost || "", description: e.description || "", url: e.url || "", source: e.source_id || "",
                 lat: e.lat, lng: e.lng, photo_path: e.photo_path, photo_credit: e.photo_credit,
                 /* the organizer's own picture, once approved (db/007, 12.06.2026) */
                 image: e.image_path ? SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/public/event-photos/" + e.image_path : "" };
      });
      window.EVENTS_HARVESTED = mdy(latest);
      if (res[3].length) {
        window.SOURCES = res[3].map(function (s) {
          return { id: s.id, name: s.name, url: s.url, covers: s.covers, categories: s.categories || [], status: s.status,
                   discovered_from: s.discovered_from, last_checked: mdy(s.last_checked), notes: s.notes, yield: s.yield, last_harvest: s.last_harvest };
        });
      }
      window.RCR_DATA_SOURCE = "supabase";
    });
  }

  // The helper files don't read the listings while loading, so they come down at the same time as the listings.
  function required(f) { return loadScript(f); }
  function optional(f) { return loadScript(f).catch(function (e) { console.warn(e.message); }); }

  function fromFiles() {
    window.RCR_DATA_SOURCE = "files";
    return Promise.all(FILES.map(required));
  }

  function start() {
    var shared = Promise.all(SHARED.map(required).concat(OPTIONAL.map(optional)));
    var listings = LIVE ? fromSupabase().catch(function (err) {
      console.warn("Supabase read failed, falling back to bundled files:", err);
      return fromFiles();
    }) : fromFiles();
    Promise.all([shared, listings]).then(function () {
      if (typeof window.RCR_BOOT === "function") { window.RCR_BOOT(); return; }
      // The page's own script comes after this file: on a slow line it may still be on its way.
      document.addEventListener("DOMContentLoaded", function () { window.RCR_BOOT(); });
    }).catch(function (err) { console.error(err); });
  }

  start();   // at once: waiting for the page to finish would also wait for the map library
})();
