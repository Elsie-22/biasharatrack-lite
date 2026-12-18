# BiasharaTrack Lite

Business management SaaS for Kenyan SMEs (sales, stock, customers, debts, expenses, suppliers, reports).

## Run locally
Open the folder in VS Code, install the "Live Server" extension, right-click `dashboard.html` -> Open with Live Server.
(Or from this folder: `python -m http.server 8000` then visit http://localhost:8000)

## Stack
HTML, CSS, vanilla JS - Supabase (Auth + PostgreSQL + RLS) - Cloudflare Pages - GitHub

## Security rules
- Only the Supabase **anon (public)** key ever goes in frontend code. Row Level Security protects the data.
- The Supabase **service_role** key and any M-Pesa Daraja secrets must NEVER be in this repo or frontend.

## Setup (Stage 2)
1. In a new Supabase project, run `supabase/01_core_schema.sql`, then `supabase/02_stage2_upgrade.sql` in the SQL Editor.
   If you already ran the earlier core schema in your project, run only `supabase/02_stage2_upgrade.sql`. It upgrades the existing tables without dropping data.
2. Put your Project URL and anon/publishable key in `js/config.js`.
3. Open `register.html` and create a test account.
