# BiasharaTrack Lite

A lightweight Kenyan small-business dashboard using vanilla HTML, CSS, and JavaScript with Supabase Auth and PostgreSQL. Business data is scoped to its members with Row Level Security (RLS).

## Set up Supabase

1. Create a Supabase project.
2. In **Project Settings → API**, copy the project URL and the `anon`/publishable key into `js/config.js`.
   - These values are used in the browser and are not secrets.
   - Never put a `service_role` key or an M-Pesa secret in this repository.
3. Open the Supabase **SQL Editor**, paste in `supabase/01_core_schema.sql`, and run it.
4. In **Authentication → URL Configuration**, set the site URL to your local or deployed app origin and add the dashboard URL to the redirect allow list. For local testing, use the origin served by your local web server.
5. In **Authentication → Providers → Email**, decide whether email confirmation is required. With confirmation enabled, users must confirm their email before the dashboard creates their business.

The schema creates a user profile on signup. The first authenticated dashboard visit creates the business and owner membership from the registration form's business name.

## Run locally

Serve this folder over HTTP; opening the HTML files directly with `file://` is not supported by Supabase authentication.

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000/login.html`. Register a user, confirm the email if required, and sign in. The dashboard reads current and previous month sales/expenses, last-seven-day totals, products, customer balances, and sale items from Supabase.

## Database notes

- The schema is in `supabase/01_core_schema.sql`; apply it in the Supabase SQL Editor for your project.
- RLS policies restrict profile access to its user and business records to authenticated business members.
- A new account starts with a business name but no sample transactions. The dashboard will show empty states until records exist.
- For registration emails to redirect correctly, configure the site URL/redirect allow list for the environment where the app is hosted.

## Deploy

Deploy the static files to a host such as Cloudflare Pages or GitHub Pages after setting the public Supabase URL/key in `js/config.js` and adding the deployed URL to Supabase's allowed redirects.
