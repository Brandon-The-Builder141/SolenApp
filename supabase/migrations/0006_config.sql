-- ============================================================================
-- Solen — 0006 goals, projects, preferences, briefs, parking lot, audit
-- ============================================================================

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  kind text not null default 'outcome' check (kind in ('habit', 'outcome', 'project')),
  target jsonb,
  status text not null default 'active' check (status in ('active', 'paused', 'complete', 'archived')),
  started_at timestamptz not null default now(),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger goals_updated_at before update on public.goals
  for each row execute function public.set_updated_at();

create index goals_user_status_idx on public.goals (user_id, status);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'paused', 'complete', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

create table public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  orb_quality text not null default 'auto' check (orb_quality in ('low', 'balanced', 'ultra', 'auto')),
  reduce_motion boolean not null default false,
  vibe_default text,
  updated_at timestamptz not null default now()
);

create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- Provider settings hold only non-secret configuration. Provider keys live in
-- server environment variables / Vercel secrets and are never stored here.
create table public.ai_provider_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  provider text not null default 'openrouter',
  enabled boolean not null default false,
  model text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create trigger ai_provider_settings_updated_at before update on public.ai_provider_settings
  for each row execute function public.set_updated_at();

create table public.voice_provider_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  provider text not null default 'fishaudio',
  enabled boolean not null default false,
  voice text,
  speed real not null default 1.0,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create trigger voice_provider_settings_updated_at before update on public.voice_provider_settings
  for each row execute function public.set_updated_at();

create table public.daily_briefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  brief_date date not null,
  content jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  unique (user_id, brief_date)
);

create index daily_briefs_user_date_idx on public.daily_briefs (user_id, brief_date desc);

create table public.parking_lot_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  note text not null,
  source_conversation_id uuid references public.conversations (id) on delete set null,
  status public.parking_lot_status not null default 'open',
  created_at timestamptz not null default now()
);

create index parking_lot_user_status_idx on public.parking_lot_items (user_id, status);

-- Audit trail for sensitive lifecycle events (memory corrections, exports, deletes).
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index audit_events_user_idx on public.audit_events (user_id, created_at desc);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id);

alter table public.goals enable row level security;
alter table public.projects enable row level security;
alter table public.user_preferences enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.ai_provider_settings enable row level security;
alter table public.voice_provider_settings enable row level security;
alter table public.daily_briefs enable row level security;
alter table public.parking_lot_items enable row level security;
alter table public.audit_events enable row level security;

create policy "goals visible to the owner"
  on public.goals for select using (user_id = auth.uid());
create policy "goals created by the owner"
  on public.goals for insert with check (user_id = auth.uid());
create policy "goals updated by the owner"
  on public.goals for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "goals deleted by the owner"
  on public.goals for delete using (user_id = auth.uid());

create policy "projects visible to the owner"
  on public.projects for select using (user_id = auth.uid());
create policy "projects created by the owner"
  on public.projects for insert with check (user_id = auth.uid());
create policy "projects updated by the owner"
  on public.projects for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "projects deleted by the owner"
  on public.projects for delete using (user_id = auth.uid());

create policy "preferences visible to the owner"
  on public.user_preferences for select using (user_id = auth.uid());
create policy "preferences created by the owner"
  on public.user_preferences for insert with check (user_id = auth.uid());
create policy "preferences updated by the owner"
  on public.user_preferences for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "notification preferences visible to the owner"
  on public.notification_preferences for select using (user_id = auth.uid());
create policy "notification preferences created by the owner"
  on public.notification_preferences for insert with check (user_id = auth.uid());
create policy "notification preferences updated by the owner"
  on public.notification_preferences for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "ai provider settings visible to the owner"
  on public.ai_provider_settings for select using (user_id = auth.uid() or user_id is null);
create policy "ai provider settings created by the owner"
  on public.ai_provider_settings for insert with check (user_id = auth.uid());
create policy "ai provider settings updated by the owner"
  on public.ai_provider_settings for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "voice provider settings visible to the owner"
  on public.voice_provider_settings for select using (user_id = auth.uid() or user_id is null);
create policy "voice provider settings created by the owner"
  on public.voice_provider_settings for insert with check (user_id = auth.uid());
create policy "voice provider settings updated by the owner"
  on public.voice_provider_settings for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "daily briefs visible to the owner"
  on public.daily_briefs for select using (user_id = auth.uid());
create policy "daily briefs created by the owner"
  on public.daily_briefs for insert with check (user_id = auth.uid());

create policy "parking lot visible to the owner"
  on public.parking_lot_items for select using (user_id = auth.uid());
create policy "parking lot created by the owner"
  on public.parking_lot_items for insert with check (user_id = auth.uid());
create policy "parking lot updated by the owner"
  on public.parking_lot_items for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "parking lot deleted by the owner"
  on public.parking_lot_items for delete using (user_id = auth.uid());

create policy "audit events visible to the owner"
  on public.audit_events for select using (user_id = auth.uid());
create policy "audit events created by the owner"
  on public.audit_events for insert with check (user_id = auth.uid());