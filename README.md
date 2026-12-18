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