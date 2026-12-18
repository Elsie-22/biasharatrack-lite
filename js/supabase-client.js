/* =========================================================
   Creates ONE Supabase client (named `db`) used by every page.
   Load order in HTML: supabase-js CDN -> config.js -> supabase-client.js -> your page script
   ========================================================= */
const isConfigured =
  typeof SUPABASE_URL === "string" &&
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("YOUR-PROJECT-ID") &&
  typeof SUPABASE_ANON_KEY === "string" &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("YOUR-ANON");

// `supabase` (lowercase) is the library loaded from the CDN
const db = isConfigured ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;