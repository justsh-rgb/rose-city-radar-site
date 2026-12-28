// Supabase connection — filled in Block 3, committed on purpose.
// The anon (public) key is designed to ship in a browser: row-level security
// decides what it can do. The service key NEVER goes in this file or this repo.
const SUPABASE_URL = "https://lvypxzqhiawlrxpecpjg.supabase.co"; // https://<project-ref>.supabase.co
// The Friday Radar signup (12.13.2026): the newsletter's own subscribe page, and the id of its embedded form (made in
// the newsletter dashboard under Subscribers, Subscribe forms). With a form id the form shows on this site; without
// one, a button opens the subscribe page.
const RCR_SUBSCRIBE_URL = "https://rosecityradar.beehiiv.com/subscribe";
const RCR_SUBSCRIBE_FORM = "cbb41c38-a4ed-4a27-8c7d-196896f78bb6";
const SUPABASE_ANON_KEY = "sb_publishable_EoMRisT0m3JLvmOwxsU8KQ_pUAYyj0l"; // Project Settings -> API -> anon public
