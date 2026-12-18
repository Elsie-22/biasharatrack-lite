-- Upgrade the existing BiasharaTrack Lite schema for Stage 2 authentication.
-- Safe to run after either the original core schema or 01_core_schema.sql.
-- This migration is idempotent and does not drop business data.

begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  business_type text not null default 'retail',
  phone text,
  plan text not null default 'starter',
  subscription_status text not null default 'trial',
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

alter table public.profiles
  add column if not exists email text not null default '',
  add column if not exists phone text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.businesses
  add column if not exists owner_id uuid,
  add column if not exists business_type text,
  add column if not exists phone text,
  add column if not exists plan text,
  add column if not exists subscription_status text,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.business_members
  add column if not exists created_at timestamptz not null default now();

update public.profiles as p
set email = coalesce(u.email, '')
from auth.users as u
where u.id = p.id and p.email = '';

update public.businesses
set owner_id = coalesce(
  owner_id,
  created_by,
  (
    select m.user_id
    from public.business_members as m
    where m.business_id = businesses.id and m.role = 'owner'
    order by m.created_at
    limit 1
  )
)
where owner_id is null;

update public.businesses
set business_type = 'retail'
where business_type is null;

update public.businesses
set subscription_status = 'trial'
where subscription_status is null;

update public.businesses
set trial_ends_at = created_at + interval '14 days'
where trial_ends_at is null;

update public.businesses
set created_by = owner_id
where created_by is null;

do $$
begin
  if exists (select 1 from public.businesses where owner_id is null) then
    raise exception 'Cannot upgrade: each business must have an owner or owner membership.';
  end if;

  if exists (
    select owner_id from public.businesses
    group by owner_id having count(*) > 1
  ) then
    raise exception 'Cannot upgrade: a user owns more than one business.';
  end if;
end;
$$;

alter table public.businesses
  alter column owner_id set not null,
  alter column business_type set default 'retail',
  alter column business_type set not null,
  alter column plan set default 'starter',
  alter column subscription_status set default 'trial',
  alter column trial_ends_at set default (now() + interval '14 days'),
  alter column subscription_status set not null,
  alter column trial_ends_at set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.businesses'::regclass
      and conname = 'businesses_owner_id_fkey'
  ) then
    alter table public.businesses
      add constraint businesses_owner_id_fkey
      foreign key (owner_id) references auth.users (id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.businesses'::regclass
      and conname = 'businesses_owner_id_key'
  ) then
    alter table public.businesses
      add constraint businesses_owner_id_key unique (owner_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.businesses'::regclass
      and conname = 'businesses_created_by_fkey'
  ) then
    alter table public.businesses
      add constraint businesses_created_by_fkey
      foreign key (created_by) references auth.users (id) on delete set null;
  end if;
end;
$$;

alter table public.businesses
  drop constraint if exists businesses_name_check,
  drop constraint if exists businesses_business_type_check,
  drop constraint if exists businesses_subscription_status_check,
  add constraint businesses_name_check
    check (char_length(btrim(name)) between 1 and 120);

alter table public.businesses
  add constraint businesses_business_type_check
    check (business_type in ('retail', 'supermarket', 'boutique', 'hardware', 'pharmacy', 'other')),
  add constraint businesses_subscription_status_check
    check (subscription_status in ('trial', 'active', 'past_due', 'cancelled'));

alter table public.business_members
  drop constraint if exists business_members_role_check,
  add constraint business_members_role_check
    check (role in ('owner', 'manager', 'cashier', 'admin', 'staff'));

create index if not exists business_members_user_idx
  on public.business_members (user_id);

insert into public.business_members (business_id, user_id, role)
select id, owner_id, 'owner'
from public.businesses
on conflict (business_id, user_id) do nothing;

create or replace function public.is_member(b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members as m
    where m.business_id = b and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_role(b uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members as m
    where m.business_id = b
      and m.user_id = auth.uid()
      and m.role = any(allowed_roles)
  );
$$;

revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.has_role(uuid, text[]) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, text[]) to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists businesses_set_updated_at on public.businesses;
create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_business_id uuid;
  biz_name text;
  biz_type text;
  user_phone text;
begin
  user_phone := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '');

  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    coalesce(new.email, ''),
    btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    user_phone
  )
  on conflict (id) do update
    set email = excluded.email;

  biz_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'business_name', '')), '');
  biz_type := coalesce(nullif(new.raw_user_meta_data ->> 'business_type', ''), 'retail');

  if biz_name is not null then
    if char_length(biz_name) not between 2 and 120 then
      raise exception 'Business name must be between 2 and 120 characters.';
    end if;

    if biz_type not in ('retail', 'supermarket', 'boutique', 'hardware', 'pharmacy', 'other') then
      biz_type := 'other';
    end if;

    insert into public.businesses (
      owner_id, name, business_type, phone, plan, subscription_status, trial_ends_at, created_by
    )
    values (
      new.id, biz_name, biz_type, user_phone, 'starter', 'trial', now() + interval '14 days', new.id
    )
    on conflict (owner_id) do nothing
    returning id into new_business_id;

    if new_business_id is null then
      select id into new_business_id
      from public.businesses
      where owner_id = new.id;
    end if;

    insert into public.business_members (business_id, user_id, role)
    values (new_business_id, new.id, 'owner')
    on conflict (business_id, user_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists businesses_select_member on public.businesses;
drop policy if exists businesses_select_members on public.businesses;
create policy businesses_select_members on public.businesses
  for select to authenticated using ((select public.is_member(id)));

drop policy if exists businesses_update_owner on public.businesses;
create policy businesses_update_owner on public.businesses
  for update to authenticated
  using ((select public.has_role(id, array['owner']::text[])))
  with check ((select public.has_role(id, array['owner']::text[])));

drop policy if exists businesses_delete_owner on public.businesses;

drop policy if exists business_members_select_member on public.business_members;
drop policy if exists members_select on public.business_members;
create policy members_select on public.business_members
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_member(business_id)));

revoke all on public.profiles, public.businesses, public.business_members from anon;

revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

revoke insert, update, delete on public.businesses from authenticated;
grant select on public.businesses to authenticated;
grant update (name, business_type, phone) on public.businesses to authenticated;

revoke insert, update, delete on public.business_members from authenticated;
grant select on public.business_members to authenticated;

commit;
