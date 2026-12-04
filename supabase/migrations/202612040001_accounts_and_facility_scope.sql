-- Account identity and facility-tree authorization for KDMC Store Management.
-- Load the authoritative KDMC facilities before assigning production accounts.
create extension if not exists pg_trgm;

create table if not exists public.facilities (
  id text primary key,
  name text not null,
  type text not null check (type in ('CDS','DS','UPHC','RPHC','HWC')),
  parent_id text references public.facilities(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id),
  check (type <> 'CDS' or id='cds')
);
create index if not exists facilities_parent_idx on public.facilities(parent_id);
create unique index if not exists facilities_single_cds_idx on public.facilities(type) where type='CDS';

create or replace function public.validate_facility_parent()
returns trigger language plpgsql security definer set search_path = public
as $$
declare parent_type text;
begin
  if new.type='CDS' then
    if new.parent_id is not null then raise exception 'CDS is the root facility'; end if;
  else
    if new.parent_id is null then raise exception 'Only CDS can be a root facility'; end if;
    select type into parent_type from public.facilities where id=new.parent_id;
    if parent_type is null then raise exception 'Choose an existing parent facility'; end if;
    if (new.type='DS' and parent_type<>'CDS') or
       (new.type in ('UPHC','RPHC') and parent_type<>'DS') or
       (new.type='HWC' and parent_type not in ('UPHC','RPHC')) then
      raise exception 'Facility parent type does not match the KDMC hierarchy';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists facilities_parent_type_guard on public.facilities;
create trigger facilities_parent_type_guard before insert or update of type,parent_id on public.facilities
for each row execute function public.validate_facility_parent();

create or replace function public.prevent_facility_cycle()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.parent_id is not null and public.facility_is_in_scope(new.id, new.parent_id) then
    raise exception 'Facility hierarchy cannot contain a cycle';
  end if;
  return new;
end;
$$;
drop trigger if exists facilities_no_cycle on public.facilities;
create trigger facilities_no_cycle before insert or update of parent_id on public.facilities
for each row execute function public.prevent_facility_cycle();

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  role text not null check (role in ('facility_admin','supervisor','counter','reader','purchase','cpo','mo','moh','dc','ac','com')),
  facility_id text not null references public.facilities(id),
  invited_by uuid references auth.users(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (role not in ('purchase','cpo','mo','moh','dc','ac','com') or facility_id = 'cds')
);
create index if not exists user_profiles_facility_idx on public.user_profiles(facility_id);
create index if not exists user_profiles_display_name_search_idx on public.user_profiles using gin (display_name gin_trgm_ops);
create index if not exists user_profiles_email_search_idx on public.user_profiles using gin (email gin_trgm_ops);
alter table public.facilities enable row level security;
alter table public.user_profiles enable row level security;

create or replace function public.facility_is_in_scope(scope_root text, target text)
returns boolean language sql stable security definer set search_path = public
as $$
  with recursive branch(id) as (
    select f.id from public.facilities f where f.id = scope_root and f.active
    union
    select child.id from public.facilities child join branch parent on child.parent_id = parent.id where child.active
  )
  select exists(select 1 from branch where id = target);
$$;

create or replace function public.can_access_facility(target text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles p
    join public.facilities target_facility on target_facility.id=can_access_facility.target and target_facility.active
    where p.user_id = auth.uid() and p.active
      and (p.role in ('facility_admin','supervisor','cpo','mo','moh','dc','ac','com')
        and public.facility_is_in_scope(p.facility_id, target)
        or p.role in ('counter','reader','purchase') and p.facility_id = target
        or p.role in ('counter','reader') and exists(select 1 from public.facilities root where root.id=p.facility_id and root.type<>'HWC')
          and public.facility_is_in_scope(p.facility_id,target))
  );
$$;

create or replace function public.can_manage_facility(target text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles p
    where p.user_id = auth.uid() and p.active
      and (p.role = 'facility_admin' or p.role in ('cpo','mo','moh','dc','ac','com'))
      and public.facility_is_in_scope(p.facility_id, target)
  );
$$;

create or replace function public.can_assign_account(target text, assigned_role text, manager uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles p join public.facilities f on f.id = target and f.active
    where p.user_id = can_assign_account.manager and p.active
      and (p.role = 'facility_admin' or p.role in ('cpo','mo','moh','dc','ac','com'))
      and public.facility_is_in_scope(p.facility_id, target)
      and assigned_role in ('facility_admin','supervisor','counter','reader','purchase','cpo','mo','moh','dc','ac','com')
      and ((assigned_role in ('purchase','cpo','mo','moh','dc','ac','com') and target = 'cds')
        or (assigned_role not in ('purchase','cpo','mo','moh','dc','ac','com') and (target <> 'cds' or assigned_role in ('facility_admin','supervisor','reader'))))
      and (assigned_role <> 'counter' or f.type in ('HWC','UPHC','RPHC'))
      and (assigned_role <> 'purchase' or p.role = 'facility_admin' and p.facility_id = 'cds')
  );
$$;

create or replace function public.account_scope_sites(manager uuid default auth.uid())
returns table(id text, name text, type text, parent_id text)
language sql stable security definer set search_path = public
as $$
  select f.id, f.name, f.type, f.parent_id
  from public.facilities f
  where f.active and exists(select 1 from public.user_profiles p where p.user_id = manager and p.active
    and ((p.role in ('facility_admin','supervisor','cpo','mo','moh','dc','ac','com') and public.facility_is_in_scope(p.facility_id,f.id))
      or (p.role in ('counter','reader','purchase') and p.facility_id=f.id)
      or (p.role in ('counter','reader') and exists(select 1 from public.facilities root where root.id=p.facility_id and root.type<>'HWC')
        and public.facility_is_in_scope(p.facility_id,f.id))))
  order by f.name;
$$;

grant execute on function public.facility_is_in_scope(text,text) to service_role;
grant execute on function public.can_access_facility(text) to authenticated, service_role;
grant execute on function public.can_manage_facility(text) to authenticated, service_role;
grant execute on function public.can_assign_account(text,text,uuid) to service_role;
revoke all on function public.facility_is_in_scope(text,text) from public, anon, authenticated;
revoke all on function public.can_access_facility(text) from public, anon;
revoke all on function public.prevent_facility_cycle() from public, anon, authenticated;
revoke all on function public.validate_facility_parent() from public, anon, authenticated;
grant execute on function public.account_scope_sites(uuid) to service_role;
revoke all on function public.can_manage_facility(text) from public, anon;
revoke all on function public.can_assign_account(text,text,uuid) from public, anon, authenticated;
revoke all on function public.account_scope_sites(uuid) from public, anon, authenticated;

create policy "users read their own profile or their managed branch"
on public.user_profiles for select to authenticated
using (user_id = auth.uid() or public.can_manage_facility(facility_id));
create policy "users see only their own facility branch"
on public.facilities for select to authenticated
using (public.can_access_facility(id));

-- Profile inserts and changes are performed only through the server API using
-- the Supabase service key after can_assign_account() has authorized the caller.
revoke insert, update, delete on public.user_profiles from anon, authenticated;
grant select on public.user_profiles, public.facilities to authenticated;
revoke insert, update, delete on public.facilities from anon, authenticated;
grant all on public.user_profiles to service_role;
