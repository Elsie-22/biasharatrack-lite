-- BiasharaTrack Lite core schema
-- Run in the Supabase SQL Editor. All business records are protected by RLS.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  plan text not null default 'Starter',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  category text not null default 'Other',
  quantity_on_hand numeric(12, 2) not null default 0 check (quantity_on_hand >= 0),
  minimum_stock numeric(12, 2) not null default 0 check (minimum_stock >= 0),
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  selling_price numeric(12, 2) not null default 0 check (selling_price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid,
  receipt_number text not null,
  payment_method text not null check (payment_method in ('cash', 'mpesa', 'credit')),
  amount numeric(12, 2) not null check (amount > 0),
  balance_due numeric(12, 2) not null default 0 check (balance_due >= 0 and balance_due <= amount),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (payment_method <> 'credit' or customer_id is not null),
  unique (id, business_id),
  unique (business_id, receipt_number),
  constraint sales_customer_business_fk
    foreign key (customer_id, business_id)
    references public.customers (id, business_id)
    on delete restrict
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sale_id uuid not null,
  product_id uuid not null,
  quantity numeric(12, 2) not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  created_at timestamptz not null default now(),
  constraint sale_items_sale_business_fk
    foreign key (sale_id, business_id)
    references public.sales (id, business_id)
    on delete cascade,
  constraint sale_items_product_business_fk
    foreign key (product_id, business_id)
    references public.products (id, business_id)
    on delete restrict
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  description text not null check (char_length(btrim(description)) between 1 and 200),
  category text not null default 'Other',
  amount numeric(12, 2) not null check (amount > 0),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'mpesa')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists products_business_stock_idx
  on public.products (business_id, active, quantity_on_hand);
create index if not exists sales_business_created_idx
  on public.sales (business_id, created_at desc);
create index if not exists sales_business_balance_idx
  on public.sales (business_id, balance_due) where balance_due > 0;
create index if not exists expenses_business_created_idx
  on public.expenses (business_id, created_at desc);
create index if not exists sale_items_business_created_idx
  on public.sale_items (business_id, created_at desc);
create index if not exists sale_items_business_sale_idx
  on public.sale_items (business_id, sale_id);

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

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists businesses_set_updated_at on public.businesses;
create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_business_member(uuid) from public, anon;
grant execute on function public.is_business_member(uuid) to authenticated;

create or replace function public.create_business(p_business_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  new_business_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication is required to create a business.';
  end if;

  if p_business_name is null or char_length(btrim(p_business_name)) not between 1 and 120 then
    raise exception 'Business name must be between 1 and 120 characters.';
  end if;

  insert into public.businesses (owner_id, name)
  values (current_user_id, btrim(p_business_name))
  on conflict (owner_id) do nothing
  returning id into new_business_id;

  if new_business_id is null then
    select id into new_business_id
    from public.businesses
    where owner_id = current_user_id;
  else
    insert into public.business_members (business_id, user_id, role)
    values (new_business_id, current_user_id, 'owner');
  end if;

  return new_business_id;
end;
$$;

revoke all on function public.create_business(text) from public, anon;
grant execute on function public.create_business(text) to authenticated;

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.expenses enable row level security;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant select, update, delete on public.businesses to authenticated;
grant select on public.business_members to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.sales to authenticated;
grant select, insert, update, delete on public.sale_items to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists businesses_select_member on public.businesses;
create policy businesses_select_member on public.businesses
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_business_member(id)));
drop policy if exists businesses_update_owner on public.businesses;
create policy businesses_update_owner on public.businesses
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists businesses_delete_owner on public.businesses;
create policy businesses_delete_owner on public.businesses
  for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists business_members_select_member on public.business_members;
create policy business_members_select_member on public.business_members
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_business_member(business_id)));

drop policy if exists products_select_member on public.products;
create policy products_select_member on public.products
  for select to authenticated using ((select public.is_business_member(business_id)));
drop policy if exists products_insert_member on public.products;
create policy products_insert_member on public.products
  for insert to authenticated with check ((select public.is_business_member(business_id)));
drop policy if exists products_update_member on public.products;
create policy products_update_member on public.products
  for update to authenticated using ((select public.is_business_member(business_id)))
  with check ((select public.is_business_member(business_id)));
drop policy if exists products_delete_member on public.products;
create policy products_delete_member on public.products
  for delete to authenticated using ((select public.is_business_member(business_id)));

drop policy if exists customers_select_member on public.customers;
create policy customers_select_member on public.customers
  for select to authenticated using ((select public.is_business_member(business_id)));
drop policy if exists customers_insert_member on public.customers;
create policy customers_insert_member on public.customers
  for insert to authenticated with check ((select public.is_business_member(business_id)));
drop policy if exists customers_update_member on public.customers;
create policy customers_update_member on public.customers
  for update to authenticated using ((select public.is_business_member(business_id)))
  with check ((select public.is_business_member(business_id)));
drop policy if exists customers_delete_member on public.customers;
create policy customers_delete_member on public.customers
  for delete to authenticated using ((select public.is_business_member(business_id)));

drop policy if exists sales_select_member on public.sales;
create policy sales_select_member on public.sales
  for select to authenticated using ((select public.is_business_member(business_id)));
drop policy if exists sales_insert_member on public.sales;
create policy sales_insert_member on public.sales
  for insert to authenticated
  with check (
    (select public.is_business_member(business_id))
    and (created_by is null or created_by = (select auth.uid()))
  );
drop policy if exists sales_update_member on public.sales;
create policy sales_update_member on public.sales
  for update to authenticated using ((select public.is_business_member(business_id)))
  with check ((select public.is_business_member(business_id)));
drop policy if exists sales_delete_member on public.sales;
create policy sales_delete_member on public.sales
  for delete to authenticated using ((select public.is_business_member(business_id)));

drop policy if exists sale_items_select_member on public.sale_items;
create policy sale_items_select_member on public.sale_items
  for select to authenticated using ((select public.is_business_member(business_id)));
drop policy if exists sale_items_insert_member on public.sale_items;
create policy sale_items_insert_member on public.sale_items
  for insert to authenticated with check ((select public.is_business_member(business_id)));
drop policy if exists sale_items_update_member on public.sale_items;
create policy sale_items_update_member on public.sale_items
  for update to authenticated using ((select public.is_business_member(business_id)))
  with check ((select public.is_business_member(business_id)));
drop policy if exists sale_items_delete_member on public.sale_items;
create policy sale_items_delete_member on public.sale_items
  for delete to authenticated using ((select public.is_business_member(business_id)));

drop policy if exists expenses_select_member on public.expenses;
create policy expenses_select_member on public.expenses
  for select to authenticated using ((select public.is_business_member(business_id)));
drop policy if exists expenses_insert_member on public.expenses;
create policy expenses_insert_member on public.expenses
  for insert to authenticated
  with check (
    (select public.is_business_member(business_id))
    and (created_by is null or created_by = (select auth.uid()))
  );
drop policy if exists expenses_update_member on public.expenses;
create policy expenses_update_member on public.expenses
  for update to authenticated using ((select public.is_business_member(business_id)))
  with check ((select public.is_business_member(business_id)));
drop policy if exists expenses_delete_member on public.expenses;
create policy expenses_delete_member on public.expenses
  for delete to authenticated using ((select public.is_business_member(business_id)));
