/* One listing's page: says so when the event has passed or the listing has changed or come off since this page was
   made, and runs the Share button. The page reads fine without it. */
(function () {
  "use strict";
  var box = document.querySelector("[data-listing]"); if (!box) return;
  var d = box.dataset, pad = function (n) { return String(n).padStart(2, "0"); };
  var now = new Date(), today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  function gone(title) {
    var g = document.getElementById("gone"); g.querySelector("b").textContent = title; g.hidden = false;
    var on = document.querySelector(".onward"); if (on) on.hidden = true;      // it points at a day that may be over
    var m = document.createElement("meta"); m.name = "robots"; m.content = "noindex"; document.head.appendChild(m);
  }
  var over = d.last && d.last < today;
  if (over) gone("This event has passed.");

  var share = document.getElementById("share");
  share.addEventListener("click", function () {
    var url = document.querySelector("link[rel=canonical]").href;
    if (navigator.share) { navigator.share({ title: d.name, url: url }).catch(function () {}); return; }
    var ok = function () { share.textContent = "Link copied"; setTimeout(function () { share.textContent = "Share"; }, 1600); };
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(ok, function () { prompt("Copy this link:", url); });
  });

  /* The listing as it is now. A changed one opens on the live site, which always shows the current details. */
  if (over || typeof SUPABASE_URL !== "string" || !SUPABASE_URL) return;
  var table = d.listing === "e" ? "events" : "activities";
  fetch(SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + table + "?select=*&status=eq.published&id=eq." + encodeURIComponent(d.id), {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY }
  }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (rows) {
    if (!rows.length) { gone("This listing has come off the radar. It may have moved or been called off."); return; }
    var r = rows[0], is = d.listing === "e"
      ? [r.name, r.starts_on, r.ends_on, r.time_text, r.venue_text, r.town, r.cost, r.url]
      : [r.name, r.schedule_text, r.town, r.cost, r.url];
    if (is.map(function (x) { return x || ""; }).join("|") !== d.was) location.replace("../?" + d.listing + "=" + encodeURIComponent(d.id));
  }).catch(function () {});
})();
