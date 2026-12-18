-- =====================================================================
-- BiasharaTrack Lite - Stage 2: core multi-tenant foundation
-- Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Fresh-project bootstrap only. Existing projects should use
-- 02_stage2_upgrade.sql instead of rerunning this file.
-- It creates: profiles, businesses, business_members + security rules (RLS)
-- + an automatic "create my business when I register" trigger.
-- =====================================================================

-- ---------- 1) TABLES ----------

-- One row per person who registers (extra info that auth.users doesn't hold)
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  phone       text,
  created_at  timestamptz not null default now()
);

-- One row per business (shop). Subscription info lives here.
create table public.businesses (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 2 and 100),
  business_type        text not null default 'retail'
                       check (business_type in ('retail','supermarket','boutique','hardware','pharmacy','other')),
  phone                text,
  plan                 text not null default 'starter'
                       check (plan in ('starter','business','professional')),
  subscription_status  text not null default 'trial'
                       check (subscription_status in ('trial','active','past_due','cancelled')),
  trial_ends_at        timestamptz not null default (now() + interval '14 days'),
  created_by           uuid references auth.users(id),
  created_at           timestamptz not null default now()
);

-- Links users to businesses. This is the table every security rule relies on.
create table public.business_members (
  business_id  uuid not null references public.businesses(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null default 'owner' check (role in ('owner','manager','cashier')),
  created_at   timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index business_members_user_idx on public.business_members(user_id);

-- ---------- 2) HELPER FUNCTIONS ----------
-- "security definer" = runs with the function owner's rights, so it can read
-- business_members without triggering the RLS policy on business_members
-- (which would cause an infinite loop). search_path is locked for safety.

create or replace function public.is_member(b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = b and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_role(b uuid, allowed_roles text[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = b and m.user_id = auth.uid() and m.role = any(allowed_roles)
  );
$$;

-- ---------- 3) ROW LEVEL SECURITY ----------
alter table public.profiles         enable row level security;
alter table public.businesses       enable row level security;
alter table public.business_members enable row level security;

-- profiles: you can read and edit only your own
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- businesses: you can see a business only if you are a member; only owners can edit
create policy "businesses_select_members" on public.businesses
  for select to authenticated using (public.is_member(id));
create policy "businesses_update_owner" on public.businesses
  for update to authenticated
  using (public.has_role(id, array['owner']))
  with check (public.has_role(id, array['owner']));

-- business_members: you can see your own memberships and your teammates
create policy "members_select" on public.business_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_member(business_id));
-- (No insert/update/delete policies on purpose: the browser cannot change
--  memberships. Only our trigger and, later, secure functions can.)

-- ---------- 4) TABLE PERMISSIONS (second layer of defence) ----------
revoke all on public.profiles, public.businesses, public.business_members from anon;

-- Owners may edit only these business columns. They can NOT edit plan,
-- subscription_status or trial_ends_at, so nobody can upgrade themselves for free.
revoke insert, update, delete on public.businesses from authenticated;
grant  update (name, business_type, phone) on public.businesses to authenticated;

revoke insert, update, delete on public.business_members from authenticated;
revoke insert, delete on public.profiles from authenticated;
grant  update (full_name, phone) on public.profiles to authenticated;

-- ---------- 5) AUTO-CREATE PROFILE + BUSINESS ON REGISTRATION ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  new_business_id uuid;
  biz_name text;
  biz_type text;
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'phone', '')
  );

  biz_name := nullif(trim(coalesce(new.raw_user_meta_data->>'business_name', '')), '');
  biz_type := coalesce(nullif(new.raw_user_meta_data->>'business_type', ''), 'retail');

  if biz_name is not null then
    insert into public.businesses (name, business_type, phone, created_by)
    values (biz_name, biz_type, nullif(new.raw_user_meta_data->>'phone', ''), new.id)
    returning id into new_business_id;

    insert into public.business_members (business_id, user_id, role)
    values (new_business_id, new.id, 'owner');
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();