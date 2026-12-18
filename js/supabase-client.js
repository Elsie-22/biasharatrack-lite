"use strict";

(function initializeSupabase() {
  const config = window.BIASHARA_CONFIG;
  const supabaseLibrary = window.supabase;
  const missingConfig = !config
    || typeof config.supabaseUrl !== "string"
    || typeof config.supabaseAnonKey !== "string"
    || !config.supabaseUrl
    || !config.supabaseAnonKey
    || config.supabaseUrl.includes("YOUR_PROJECT_REF")
    || config.supabaseAnonKey.includes("YOUR_SUPABASE_ANON_KEY");

  if (!supabaseLibrary || typeof supabaseLibrary.createClient !== "function") {
    window.BIASHARA_SUPABASE_ERROR = "The Supabase client could not load. Check your internet connection and reload.";
    console.error(window.BIASHARA_SUPABASE_ERROR);
    return;
  }

  if (missingConfig) {
    window.BIASHARA_SUPABASE_ERROR = "Add your Supabase project URL and anon key in js/config.js before using authentication.";
    console.error(window.BIASHARA_SUPABASE_ERROR);
    return;
  }

  try {
    window.biasharaSupabase = supabaseLibrary.createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true
      }
    });
  } catch (error) {
    window.BIASHARA_SUPABASE_ERROR = error instanceof Error ? error.message : "The Supabase configuration is invalid.";
    console.error("Supabase client initialization failed:", error);
  }
})();
