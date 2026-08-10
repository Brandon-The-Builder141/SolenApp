-- ============================================================================
-- Solen — 0001 identity, enums, helpers
-- Applies: shared enums, helper functions, profiles, households.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.conversation_type as enum ('private', 'household');
create type public.message_role as enum ('user', 'assistant', 'system', 'tool');
create type public.message_status as enum ('pending', 'streaming', 'complete', 'error');

create type public.memory_status as enum ('active', 'uncertain', 'superseded', 'rejected');
create type public.memory_source as enum (
  'user', 'assistant_observation', 'assistant_infer', 'import', 'correction'
);
create type public.privacy_scope as enum ('private', 'household_shared');
create type public.memory_category as enum (
  'preference', 'fact', 'event', 'routine', 'goal', 'relationship',
  'identity', 'health', 'food', 'work', 'household', 'other'
);

create type public.episode_kind as enum (
  'conversation', 'session', 'cooking', 'workout', 'coding', 'routine', 'event', 'other'
);
create type public.evidence_kind as enum (
  'explicit_confirmation', 'user_statement', 'assistant_observation', 'import', 'correction'
);

create type public.session_type as enum (
  'cooking', 'workout', 'coding', 'cleaning', 'routine', 'meal_prep', 'custom'
);
create type public.session_status as enum ('idle', 'active', 'paused', 'completed', 'cancelled');
create type public.step_status as enum ('waiting', 'current', 'done', 'skipped');
create type public.timer_status as enum ('running', 'paused', 'completed', 'cancelled');

create type public.grocery_status as enum (
  'confirmed_available', 'probably_available', 'running_low', 'out', 'unknown'
);

create type public.household_role as enum ('owner', 'member');
create type public.household_membership_status as enum ('active', 'invited', 'left');

create type public.reminder_frequency as enum ('once', 'daily', 'weekly', 'monthly', 'custom');
create type public.parking_lot_status as enum ('open', 'parked', 'done', 'discarded');

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- Keeps updated_at current on every row change.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- True when the calling user is an active member of the household.
create or replace function public.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members hm
    where hm.household_id = p_household_id
      and hm.user_id = auth.uid()
      and hm.status = 'active'
  );
$$;

-- Auto-create a profile row on signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

create policy "profiles are viewable by the owner"
  on public.profiles for select using (auth.uid() = id);
create policy "users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);
create policy "users can update their own profile"
  on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- households + household_members
-- ---------------------------------------------------------------------------

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger households_updated_at before update on public.households
  for each row execute function public.set_updated_at();

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.household_role not null default 'member',
  status public.household_membership_status not null default 'active',
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, user_id)
);

create index household_members_household_idx
  on public.household_members (household_id) where status = 'active';
create index household_members_user_idx
  on public.household_members (user_id) where status = 'active';

alter table public.households enable row level security;
alter table public.household_members enable row level security;

create policy "households visible to active members"
  on public.households for select
  using (public.is_household_member(id) or created_by = auth.uid());
create policy "users can create households"
  on public.households for insert
  with check (created_by = auth.uid());
create policy "owners can update their household"
  on public.households for update
  using (created_by = auth.uid())
  with check (created_by = auth.uid());
create policy "owners can delete their household"
  on public.households for delete
  using (created_by = auth.uid());

create policy "members visible within a household"
  on public.household_members for select
  using (public.is_household_member(household_id) or user_id = auth.uid());
create policy "users can join their own membership"
  on public.household_members for insert
  with check (user_id = auth.uid());
create policy "users can update their own membership"
  on public.household_members for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "users can leave a household"
  on public.household_members for delete
  using (user_id = auth.uid());