-- ============================================================================
-- Solen — 0004 guided sessions + timers
-- Sessions are driven by an explicit state machine. Timers are pure
-- timestamp math; the AI model never tracks elapsed time.
-- ============================================================================

create table public.guided_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  type public.session_type not null default 'custom',
  title text not null,
  recipe_id uuid,
  status public.session_status not null default 'idle',
  current_position int not null default 0,
  started_at timestamptz,
  ended_at timestamptz,
  paused_at timestamptz,
  progress jsonb,
  parameters jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger guided_sessions_updated_at before update on public.guided_sessions
  for each row execute function public.set_updated_at();

create index guided_sessions_user_status_idx on public.guided_sessions (user_id, status);

create table public.session_steps (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.guided_sessions (id) on delete cascade,
  position int not null,
  title text not null,
  instruction text not null,
  duration_seconds int,
  timer_label text,
  help_text text,
  status public.step_status not null default 'waiting',
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (session_id, position)
);

create index session_steps_session_idx on public.session_steps (session_id, position);

create table public.timers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid references public.guided_sessions (id) on delete set null,
  label text not null,
  duration_seconds int not null check (duration_seconds > 0),
  started_at timestamptz,
  ends_at timestamptz,
  paused_at timestamptz,
  remaining_when_paused int,
  status public.timer_status not null default 'running',
  completion_message text,
  speak_on_completion boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'running' or started_at is not null)
);

create trigger timers_updated_at before update on public.timers
  for each row execute function public.set_updated_at();

create index timers_user_status_idx on public.timers (user_id, status);
create index timers_session_idx on public.timers (session_id);
create index timers_ends_at_idx on public.timers (ends_at)
  where status = 'running';

alter table public.guided_sessions enable row level security;
alter table public.session_steps enable row level security;
alter table public.timers enable row level security;

create policy "sessions visible to the owner or household members"
  on public.guided_sessions for select
  using (
    user_id = auth.uid()
    or (household_id is not null and public.is_household_member(household_id))
  );
create policy "sessions created by the owner"
  on public.guided_sessions for insert
  with check (
    user_id = auth.uid()
    and (household_id is null or public.is_household_member(household_id))
  );
create policy "sessions updated by the owner"
  on public.guided_sessions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "sessions deleted by the owner"
  on public.guided_sessions for delete
  using (user_id = auth.uid());

create policy "steps visible through the session"
  on public.session_steps for select
  using (
    exists (
      select 1 from public.guided_sessions s
      where s.id = session_id
        and (
          s.user_id = auth.uid()
          or (s.household_id is not null and public.is_household_member(s.household_id))
        )
    )
  );
create policy "steps created by the session owner"
  on public.session_steps for insert
  with check (
    exists (
      select 1 from public.guided_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );
create policy "steps updated by the session owner"
  on public.session_steps for update
  using (
    exists (
      select 1 from public.guided_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.guided_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );
create policy "steps deleted by the session owner"
  on public.session_steps for delete
  using (
    exists (
      select 1 from public.guided_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

create policy "timers visible to the owner"
  on public.timers for select using (user_id = auth.uid());
create policy "timers created by the owner"
  on public.timers for insert with check (user_id = auth.uid());
create policy "timers updated by the owner"
  on public.timers for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "timers deleted by the owner"
  on public.timers for delete using (user_id = auth.uid());