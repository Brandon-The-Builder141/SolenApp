-- ============================================================================
-- Solen — 0005 lifestyle: groceries, meals, progress, reminders, playlists
-- ============================================================================

-- Groceries are real user-entered items with an honest inventory state.
-- Solen never pretends to know exact inventory.
create table public.grocery_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  store text,
  status text not null default 'planned' check (status in ('planned', 'ordered', 'received', 'cancelled')),
  total numeric(10, 2),
  ordered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger grocery_orders_updated_at before update on public.grocery_orders
  for each row execute function public.set_updated_at();

create table public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.grocery_orders (id) on delete set null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  name text not null,
  quantity text,
  status public.grocery_status not null default 'unknown',
  category text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger grocery_items_updated_at before update on public.grocery_items
  for each row execute function public.set_updated_at();

create index grocery_items_user_status_idx on public.grocery_items (user_id, status);
create index grocery_items_household_status_idx on public.grocery_items (household_id, status);
create index grocery_items_order_idx on public.grocery_items (order_id);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  title text not null,
  description text,
  servings int not null default 2 check (servings > 0),
  total_minutes int,
  vibes text[] not null default '{}',
  rating smallint check (rating between 1 and 5),
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger recipes_updated_at before update on public.recipes
  for each row execute function public.set_updated_at();

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  name text not null,
  quantity numeric(10, 2),
  unit text,
  is_optional boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id);

create table public.recipe_steps (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position int not null,
  instruction text not null,
  duration_seconds int,
  timer_label text,
  created_at timestamptz not null default now(),
  unique (recipe_id, position)
);

create index recipe_steps_recipe_idx on public.recipe_steps (recipe_id, position);

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  title text not null,
  week_start date not null,
  budget numeric(10, 2),
  store text,
  household_size int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger meal_plans_updated_at before update on public.meal_plans
  for each row execute function public.set_updated_at();

create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  meal_plan_id uuid not null references public.meal_plans (id) on delete cascade,
  day date not null,
  meal_kind text not null default 'dinner' check (meal_kind in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid references public.recipes (id) on delete set null,
  notes text,
  servings int not null default 1,
  created_at timestamptz not null default now()
);

create index meal_plan_entries_plan_idx on public.meal_plan_entries (meal_plan_id);
create index meal_plan_entries_day_idx on public.meal_plan_entries (day);

create table public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  eaten_at timestamptz not null default now(),
  meal_kind text not null check (meal_kind in ('breakfast', 'lunch', 'dinner', 'snack')),
  description text,
  recipe_id uuid references public.recipes (id) on delete set null,
  hunger_before smallint check (hunger_before between 1 and 5),
  fullness_after smallint check (fullness_after between 1 and 5),
  satisfaction smallint check (satisfaction between 1 and 5),
  created_at timestamptz not null default now()
);

create index meal_logs_user_eaten_idx on public.meal_logs (user_id, eaten_at desc);

create table public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  logged_on date not null,
  weight_kg numeric(5, 2) not null check (weight_kg > 0 and weight_kg < 500),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, logged_on)
);

create index weight_logs_user_date_idx on public.weight_logs (user_id, logged_on desc);

create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  logged_on date not null default current_date,
  amount_ml int not null check (amount_ml > 0),
  created_at timestamptz not null default now()
);

create index water_logs_user_date_idx on public.water_logs (user_id, logged_on desc);

create table public.sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  logged_on date not null,
  duration_minutes int not null check (duration_minutes > 0),
  quality smallint check (quality between 1 and 5),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, logged_on)
);

create index sleep_logs_user_date_idx on public.sleep_logs (user_id, logged_on desc);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  title text not null,
  body text,
  frequency public.reminder_frequency not null default 'once',
  repeat jsonb,
  due_at timestamptz,
  next_remind_at timestamptz,
  done_at timestamptz,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger reminders_updated_at before update on public.reminders
  for each row execute function public.set_updated_at();

create index reminders_user_status_idx on public.reminders (user_id, next_remind_at)
  where done_at is null;
create index reminders_next_remind_idx on public.reminders (next_remind_at)
  where done_at is null;

-- Playlists are saved links only; Solen opens them, never re-implements music.
create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mood text not null check (mood in ('cooking', 'workout', 'coding', 'calm', 'driving', 'sleep', 'custom')),
  name text not null,
  url text not null,
  platform text,
  notes text,
  created_at timestamptz not null default now()
);

create index playlists_user_mood_idx on public.playlists (user_id, mood);

alter table public.grocery_orders enable row level security;
alter table public.grocery_items enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;
alter table public.meal_plans enable row level security;
alter table public.meal_plan_entries enable row level security;
alter table public.meal_logs enable row level security;
alter table public.weight_logs enable row level security;
alter table public.water_logs enable row level security;
alter table public.sleep_logs enable row level security;
alter table public.reminders enable row level security;
alter table public.playlists enable row level security;

-- Household-shareable resources share a single RLS shape: owner always,
-- plus household members when a household_id is present. Private user data
-- (meal/weight/water/sleep logs) is owner-only.

create policy "grocery orders visible to owner or household members"
  on public.grocery_orders for select
  using (user_id = auth.uid() or (household_id is not null and public.is_household_member(household_id)));
create policy "grocery orders created by the owner"
  on public.grocery_orders for insert
  with check (user_id = auth.uid() and (household_id is null or public.is_household_member(household_id)));
create policy "grocery orders updated by the owner"
  on public.grocery_orders for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "grocery orders deleted by the owner"
  on public.grocery_orders for delete using (user_id = auth.uid());

create policy "grocery items visible to owner or household members"
  on public.grocery_items for select
  using (user_id = auth.uid() or (household_id is not null and public.is_household_member(household_id)));
create policy "grocery items created by the owner"
  on public.grocery_items for insert
  with check (user_id = auth.uid() and (household_id is null or public.is_household_member(household_id)));
create policy "grocery items updated by the owner"
  on public.grocery_items for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "grocery items deleted by the owner"
  on public.grocery_items for delete using (user_id = auth.uid());

create policy "recipes visible to owner or household members"
  on public.recipes for select
  using (user_id = auth.uid() or (household_id is not null and public.is_household_member(household_id)));
create policy "recipes created by the owner"
  on public.recipes for insert
  with check (user_id = auth.uid() and (household_id is null or public.is_household_member(household_id)));
create policy "recipes updated by the owner"
  on public.recipes for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "recipes deleted by the owner"
  on public.recipes for delete using (user_id = auth.uid());

create policy "ingredients visible through the recipe"
  on public.recipe_ingredients for select
  using (exists (select 1 from public.recipes r where r.id = recipe_id
    and (r.user_id = auth.uid() or (r.household_id is not null and public.is_household_member(r.household_id)))));
create policy "ingredients created by the recipe owner"
  on public.recipe_ingredients for insert
  with check (exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = auth.uid()));
create policy "ingredients updated by the recipe owner"
  on public.recipe_ingredients for update
  using (exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = auth.uid()));
create policy "ingredients deleted by the recipe owner"
  on public.recipe_ingredients for delete
  using (exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = auth.uid()));

create policy "recipe steps visible through the recipe"
  on public.recipe_steps for select
  using (exists (select 1 from public.recipes r where r.id = recipe_id
    and (r.user_id = auth.uid() or (r.household_id is not null and public.is_household_member(r.household_id)))));
create policy "recipe steps created by the recipe owner"
  on public.recipe_steps for insert
  with check (exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = auth.uid()));
create policy "recipe steps updated by the recipe owner"
  on public.recipe_steps for update
  using (exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = auth.uid()));
create policy "recipe steps deleted by the recipe owner"
  on public.recipe_steps for delete
  using (exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = auth.uid()));

create policy "meal plans visible to owner or household members"
  on public.meal_plans for select
  using (user_id = auth.uid() or (household_id is not null and public.is_household_member(household_id)));
create policy "meal plans created by the owner"
  on public.meal_plans for insert
  with check (user_id = auth.uid() and (household_id is null or public.is_household_member(household_id)));
create policy "meal plans updated by the owner"
  on public.meal_plans for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "meal plans deleted by the owner"
  on public.meal_plans for delete using (user_id = auth.uid());

create policy "meal plan entries visible through the plan"
  on public.meal_plan_entries for select
  using (exists (select 1 from public.meal_plans p where p.id = meal_plan_id
    and (p.user_id = auth.uid() or (p.household_id is not null and public.is_household_member(p.household_id)))));
create policy "meal plan entries created by the plan owner"
  on public.meal_plan_entries for insert
  with check (exists (select 1 from public.meal_plans p where p.id = meal_plan_id and p.user_id = auth.uid()));
create policy "meal plan entries updated by the plan owner"
  on public.meal_plan_entries for update
  using (exists (select 1 from public.meal_plans p where p.id = meal_plan_id and p.user_id = auth.uid()));
create policy "meal plan entries deleted by the plan owner"
  on public.meal_plan_entries for delete
  using (exists (select 1 from public.meal_plans p where p.id = meal_plan_id and p.user_id = auth.uid()));

create policy "meal logs visible to the owner"
  on public.meal_logs for select using (user_id = auth.uid());
create policy "meal logs created by the owner"
  on public.meal_logs for insert with check (user_id = auth.uid());
create policy "meal logs updated by the owner"
  on public.meal_logs for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "meal logs deleted by the owner"
  on public.meal_logs for delete using (user_id = auth.uid());

create policy "weight logs visible to the owner"
  on public.weight_logs for select using (user_id = auth.uid());
create policy "weight logs created by the owner"
  on public.weight_logs for insert with check (user_id = auth.uid());
create policy "weight logs updated by the owner"
  on public.weight_logs for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "water logs visible to the owner"
  on public.water_logs for select using (user_id = auth.uid());
create policy "water logs created by the owner"
  on public.water_logs for insert with check (user_id = auth.uid());

create policy "sleep logs visible to the owner"
  on public.sleep_logs for select using (user_id = auth.uid());
create policy "sleep logs created by the owner"
  on public.sleep_logs for insert with check (user_id = auth.uid());
create policy "sleep logs updated by the owner"
  on public.sleep_logs for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "reminders visible to owner or household members"
  on public.reminders for select
  using (user_id = auth.uid() or (household_id is not null and public.is_household_member(household_id)));
create policy "reminders created by the owner"
  on public.reminders for insert
  with check (user_id = auth.uid() and (household_id is null or public.is_household_member(household_id)));
create policy "reminders updated by the owner"
  on public.reminders for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "reminders deleted by the owner"
  on public.reminders for delete using (user_id = auth.uid());

create policy "playlists visible to owner or household members"
  on public.playlists for select
  using (user_id = auth.uid() or (household_id is not null and public.is_household_member(household_id)));
create policy "playlists created by the owner"
  on public.playlists for insert
  with check (user_id = auth.uid() and (household_id is null or public.is_household_member(household_id)));
create policy "playlists updated by the owner"
  on public.playlists for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "playlists deleted by the owner"
  on public.playlists for delete using (user_id = auth.uid());