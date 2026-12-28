// Rose City Radar — Block 4: the map.
// Pins are places (venues and standing favorites), not events. Each pin carries the count of
// upcoming events there; MapLibre's built-in clustering groups pins into numbered circles that
// split as you zoom. Coordinates come from GEOCODE (js/geocode.js, generated from
// data/geocode.json) today and from venues.lat/lng once the database carries them.
// Tiles: OpenFreeMap (free, attribution shown). Library: MapLibre GL JS from a pinned CDN.
(function () {
  "use strict";
  var STYLE = "https://tiles.openfreemap.org/styles/dark";
  var ROSE = "#e8415e";
  var GREEN = "#7be0a3";   // the radar green: the chosen place

  var normName = function (s) {
    return (s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  };
  var venueName = function (v) { return normName((v || "").split(" @ ")[0].split(/,\s*\d/)[0].split(",")[0]); };
  var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); };

  // Build the place index: exact keys (name + aliases) and a containment list for longer names.
  function buildPlaces(geocode) {
    var exact = {}, contain = [], places = [];
    // Two passes so a place's own name always beats another place's alias.
    var bySpot = {};
    geocode.forEach(function (g) {
      // Same spot (within ~10 m) = same place under another name (TXM Tyler / Texas Music City).
      var spot = g.lat.toFixed(4) + "," + g.lng.toFixed(4);
      var p = bySpot[spot];
      if (!p) {
        p = bySpot[spot] = { name: g.n, lat: g.lat, lng: g.lng, url: g.u || null, events: [], acts: [], cats: {}, kinds: {} };
        places.push(p);
      } else if (!p.url && g.u) p.url = g.u;
      var k = normName(g.n);
      if (k && !exact[k]) exact[k] = p;
    });
    geocode.forEach(function (g) {
      var p = bySpot[g.lat.toFixed(4) + "," + g.lng.toFixed(4)];
      [g.n].concat(g.a || []).forEach(function (n) {
        var k = normName(n); if (!k) return;
        if (!exact[k]) exact[k] = p;
        if (k.length >= 8) contain.push([k, p]);
      });
    });
    contain.sort(function (a, b) { return b[0].length - a[0].length; });
    return { exact: exact, contain: contain, places: places };
  }
  function findPlace(idx, raw) {
    var k = venueName(raw); if (!k) return null;
    if (idx.exact[k]) return idx.exact[k];
    var full = normName(raw);
    for (var i = 0; i < idx.contain.length; i++) if (full.indexOf(idx.contain[i][0]) >= 0) return idx.contain[i][1];
    return null;
  }

  // Dates and place from the page's When and Where (js/whenwhere.js, 12.13.2026): inWhen(e) keeps the events on the
  // chosen days; origin + radius keep the places within that many straight-line miles.
  var scope = { inWhen: null, origin: null, radius: null };
  var miles = function (a, b) {
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.pow(Math.sin(dLng / 2), 2);
    return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  var inScope = function (e, kind) {
    return (!kind || (e.kinds || []).indexOf(kind) >= 0) && (!scope.inWhen || scope.inWhen(e));
  };
  var countFor = function (p, kind) {
    return kind || scope.inWhen ? p.events.filter(function (e) { return inScope(e, kind); }).length : p.events.length;
  };
  // A place passes the filter when it has something in the lane and (if a type or dates are chosen) an event of
  // that type on those dates, and (if a place is chosen) it sits within the distance.
  var passes = function (p, lane, kind) {
    if (scope.origin && scope.radius != null && miles(scope.origin, p) > scope.radius + 1e-9) return false;
    if (lane && !p.cats[lane]) return false;
    return kind || scope.inWhen ? countFor(p, kind) > 0 : (p.events.length || p.acts.length) > 0;
  };
  // The ring around the chosen place: a 96-point circle, radius in miles.
  function ringGeoJSON() {
    if (!scope.origin || scope.radius == null) return { type: "FeatureCollection", features: [] };
    var o = scope.origin, pts = [], dLat = scope.radius / 69.05, dLng = scope.radius / (69.17 * Math.cos(o.lat * Math.PI / 180));
    for (var i = 0; i <= 96; i++) { var t = i / 96 * 2 * Math.PI; pts.push([o.lng + dLng * Math.cos(t), o.lat + dLat * Math.sin(t)]); }
    return { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [pts] }, properties: {} }] };
  }
  function originGeoJSON() {
    if (!scope.origin) return { type: "FeatureCollection", features: [] };
    return { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [scope.origin.lng, scope.origin.lat] },
      properties: { name: scope.origin.name || "" } }] };
  }
  function toGeoJSON(places, lane, kind) {
    return {
      type: "FeatureCollection",
      features: places.map(function (p, i) { return [p, i]; }).filter(function (pi) { return passes(pi[0], lane, kind); })
        .map(function (pi) {
          var p = pi[0], i = pi[1], n = countFor(p, kind);
          return { type: "Feature", id: i, geometry: { type: "Point", coordinates: [p.lng, p.lat] },
                   properties: { i: i, name: p.name, count: n, label: n > 1 ? String(n) : "" } };
        })
    };
  }

  function popupHTML(p, o) {
    var weekend = p.events.filter(function (e) { return (e.days || [e.date]).some(function (d) { return o.weekend.indexOf(d) >= 0; }); }).length;
    var evs = scope.inWhen ? p.events.filter(function (e) { return scope.inWhen(e); }) : p.events;
    var away = scope.origin ? miles(scope.origin, p) : null;
    var awayText = away == null ? "" : (away < 1 ? "Under 1 mi" : Math.round(away) + " mi") + (scope.origin.name === "You" ? " away" : " from " + scope.origin.name);
    var next = evs.slice(0, 3).map(function (e) {
      var when = e.end_date && e.end_date !== e.date ? o.md(e.date) + '–' + o.md(e.end_date) : o.md(e.date);   // a run of days shows its span
      return '<li><span class="mp-date">' + esc(when) + '</span> ' +
        (e.url ? '<a href="' + esc(e.url) + '" target="_blank" rel="noopener">' + esc(e.name) + '</a>' : esc(e.name)) + '</li>';
    }).join("");
    var acts = p.acts.slice(0, 2).map(function (a) { return esc(a.name); }).join(" · ");
    var url = p.url || (p.acts[0] && p.acts[0].url) || null;
    return '<div class="mp">' +
      '<div class="mp-name">' + esc(p.name) + '</div>' +
      '<div class="mp-meta">' + (awayText ? esc(awayText) + ' · ' : '') + (scope.inWhen ? evs.length + ' on those days' : p.events.length ? p.events.length + ' coming up' + (weekend ? ' · ' + weekend + ' this weekend' : '') : 'standing favorite') + '</div>' +
      (next ? '<ul class="mp-list">' + next + '</ul>' : '') +
      (acts ? '<div class="mp-acts">' + acts + '</div>' : '') +
      (url ? '<a class="mp-link" href="' + esc(url) + '" target="_blank" rel="noopener">' + linkLabel(url) + ' →</a>' : '') +
      '</div>';
  }

  // o: { el, cities, city, activities, events, geocode, weekend, md, reduced, onCount }
  function init(o) {
    if (typeof maplibregl === "undefined") { console.warn("MapLibre not loaded; map skipped"); return null; }
    var idx = buildPlaces(o.geocode || []);
    var matched = 0;
    o.events.forEach(function (e) {
      var p = findPlace(idx, e.venue); if (!p) return;
      matched++; p.events.push(e);
      (e.categories || []).forEach(function (c) { p.cats[c] = true; });
      (e.kinds || []).forEach(function (k) { p.kinds[k] = true; });
    });
    o.activities.forEach(function (a) {
      if (a.cadence !== "venue") return;
      var p = idx.exact[normName(a.name)]; if (!p) return;
      p.acts.push(a);
      (a.categories || []).forEach(function (c) { p.cats[c] = true; });
    });
    idx.places.forEach(function (p) { p.events.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }); });
    var live = idx.places.filter(function (p) { return p.events.length || p.acts.length; });

    var city = o.city || { lat: 32.3513, lng: -95.3011, radius: 35 };
    var map = new maplibregl.Map({
      container: o.el, style: STYLE, center: [city.lng, city.lat], zoom: 9.3, minZoom: 7, maxZoom: 17,
      attributionControl: { compact: true }, cooperativeGestures: true
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    // The panel can change size after the map starts (late layout, a hidden tab, a rotated phone):
    // keep the canvas matched to it so the map never draws into only part of the panel.
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(function () { map.resize(); }).observe(map.getContainer());
    }
    var lane = null, kind = null, popup = null, loaded = false, pendingFit = false, home = city;
    // fit the map to the ring (or center on the place at any distance); with no place, back to the city view
    function fitScope() {
      var dur = o.reduced ? 0 : 700;
      if (scope.origin && scope.radius != null) {
        var dLat = scope.radius / 69.05, dLng = scope.radius / (69.17 * Math.cos(scope.origin.lat * Math.PI / 180));
        map.fitBounds([[scope.origin.lng - dLng, scope.origin.lat - dLat], [scope.origin.lng + dLng, scope.origin.lat + dLat]], { padding: 28, duration: dur });
      } else if (scope.origin) map.easeTo({ center: [scope.origin.lng, scope.origin.lat], zoom: 9.3, duration: dur });
      else map.easeTo({ center: [home.lng, home.lat], zoom: 9.3, duration: dur });
    }

    // A pop-up sits above its pin. If any of it would fall outside the map (a pin near the edge, a narrow phone),
    // slide the map until all of it shows, clear of the zoom buttons in the top right corner.
    function keepInView(pop) {
      var box = map.getContainer().getBoundingClientRect(), r = pop.getElement().getBoundingClientRect(), m = 10;
      var dx = r.left < box.left + m ? r.left - box.left - m : r.right > box.right - m ? r.right - box.right + m : 0;
      var top = box.top + (r.right - dx > box.right - 56 ? 88 : m);
      var dy = r.top < top ? r.top - top : r.bottom > box.bottom - m ? r.bottom - box.bottom + m : 0;
      if (dx || dy) map.panBy([dx, dy], { duration: o.reduced ? 0 : 350 });
    }

    map.on("load", function () {
      // the ring and the chosen place sit under the pins; the place's dot and name on top
      map.addSource("ww-ring", { type: "geojson", data: ringGeoJSON() });
      map.addSource("ww-origin", { type: "geojson", data: originGeoJSON() });
      map.addLayer({ id: "ww-ring-fill", type: "fill", source: "ww-ring", paint: { "fill-color": ROSE, "fill-opacity": 0.07 } });
      map.addLayer({ id: "ww-ring-line", type: "line", source: "ww-ring",
        paint: { "line-color": ROSE, "line-opacity": 0.85, "line-width": 1.6, "line-dasharray": [3, 2.5] } });
      map.addSource("places", { type: "geojson", data: toGeoJSON(live, lane, kind), cluster: true, clusterMaxZoom: 14, clusterRadius: 46 });
      map.addLayer({ id: "clusters", type: "circle", source: "places", filter: ["has", "point_count"],
        paint: { "circle-color": ROSE, "circle-opacity": .92,
                 "circle-radius": ["step", ["get", "point_count"], 16, 10, 20, 30, 25, 80, 30],
                 "circle-stroke-width": 2, "circle-stroke-color": "rgba(243,240,233,.55)" } });
      map.addLayer({ id: "cluster-count", type: "symbol", source: "places", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Noto Sans Bold"] },
        paint: { "text-color": "#16090b" } });
      map.addLayer({ id: "pins", type: "circle", source: "places", filter: ["!", ["has", "point_count"]],
        paint: { "circle-color": ROSE, "circle-radius": ["case", [">", ["get", "count"], 1], 9, 6],
                 "circle-stroke-width": 1.5, "circle-stroke-color": "#f3f0e9" } });
      map.addLayer({ id: "pin-count", type: "symbol", source: "places", filter: ["!", ["has", "point_count"]],
        layout: { "text-field": ["get", "label"], "text-size": 10, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true },
        paint: { "text-color": "#16090b" } });

      map.addLayer({ id: "ww-origin-halo", type: "circle", source: "ww-origin",
        paint: { "circle-color": GREEN, "circle-opacity": 0.25, "circle-radius": 13 } });
      map.addLayer({ id: "ww-origin-dot", type: "circle", source: "ww-origin",
        paint: { "circle-color": GREEN, "circle-radius": 7, "circle-stroke-width": 2, "circle-stroke-color": "#0b100e" } });
      map.addLayer({ id: "ww-origin-name", type: "symbol", source: "ww-origin",
        layout: { "text-field": ["get", "name"], "text-size": 12, "text-font": ["Noto Sans Bold"], "text-offset": [0, 1.5], "text-anchor": "top", "text-allow-overlap": true },
        paint: { "text-color": GREEN, "text-halo-color": "#0b100e", "text-halo-width": 1.6 } });
      loaded = true;
      if (pendingFit) { fitScope(); pendingFit = false; }

      map.on("click", "clusters", function (ev) {
        var f = map.queryRenderedFeatures(ev.point, { layers: ["clusters"] })[0];
        map.getSource("places").getClusterExpansionZoom(f.properties.cluster_id).then(function (z) {
          map.easeTo({ center: f.geometry.coordinates, zoom: z, duration: o.reduced ? 0 : 500 });
        });
      });
      map.on("click", "pins", function (ev) {
        var f = ev.features[0], p = live[f.properties.i];
        if (popup) popup.remove();
        popup = new maplibregl.Popup({ offset: 12, anchor: "bottom", maxWidth: Math.min(300, map.getContainer().clientWidth - 20) + "px" })
          .setLngLat(f.geometry.coordinates).setHTML(popupHTML(p, o)).addTo(map);
        keepInView(popup);
      });
      ["clusters", "pins"].forEach(function (l) {
        map.on("mouseenter", l, function () { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", l, function () { map.getCanvas().style.cursor = ""; });
      });
      report();
    });

    function report() {
      var shown = live.filter(function (p) { return passes(p, lane, kind); });
      var ev = shown.reduce(function (n, p) { return n + countFor(p, kind); }, 0);
      if (o.onCount) o.onCount({ places: shown.length, events: ev, matched: matched, total: o.events.length, lane: lane, kind: kind });
    }

    return {
      map: map,
      setFilter: function (c, k) {
        lane = c || null; kind = k || null;
        if (popup) popup.remove();
        var src = map.getSource("places"); if (src) src.setData(toGeoJSON(live, lane, kind));
        report();
      },
      setLane: function (c) { this.setFilter(c, kind); },
      // s: { inWhen(e) or null, origin {lat, lng, name} or null, radius in miles or null }
      setScope: function (s) {
        var prev = scope;
        scope = { inWhen: s.inWhen || null, origin: s.origin || null, radius: s.origin ? s.radius : null };
        if (popup) popup.remove();
        var src = map.getSource("places"); if (src) src.setData(toGeoJSON(live, lane, kind));
        var ring = map.getSource("ww-ring"); if (ring) ring.setData(ringGeoJSON());
        var org = map.getSource("ww-origin"); if (org) org.setData(originGeoJSON());
        var moved = (prev.origin ? prev.origin.lat + "," + prev.origin.lng : "") !== (scope.origin ? scope.origin.lat + "," + scope.origin.lng : "")
          || prev.radius !== scope.radius;
        if (moved) { if (loaded) fitScope(); else pendingFit = true; }
        report();
      },
      setCity: function (c) {
        if (!c) return;
        home = c;
        map.flyTo({ center: [c.lng, c.lat], zoom: 9.3, duration: o.reduced ? 0 : 900 });
      },
      stats: { places: live.length, matched: matched, total: o.events.length }
    };
  }

  window.RCR_MAP = { init: init };
})();
