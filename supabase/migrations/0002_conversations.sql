-- ============================================================================
-- Solen — 0002 conversations, messages, working context
-- ============================================================================

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  type public.conversation_type not null default 'private',
  title text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type <> 'household' or household_id is not null)
);

create trigger conversations_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.message_role not null,
  content text not null default '',
  data jsonb,
  pressure_snapshot jsonb,
  status public.message_status not null default 'complete',
  created_at timestamptz not null default now()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_user_idx on public.messages (user_id, created_at);

-- Working memory: the user's live context on this device. One row per user.
create table public.working_contexts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  active_conversation_id uuid references public.conversations (id) on delete set null,
  current_task jsonb,
  cooking_session_id uuid,
  coding_objective text,
  pressure_snapshot jsonb,
  immediate_facts jsonb not null default '[]'::jsonb,
  timers_snapshot jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create trigger working_contexts_updated_at before update on public.working_contexts
  for each row execute function public.set_updated_at();

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.working_contexts enable row level security;

-- Conversations: owner always; household conversations also visible to members.
create policy "conversations visible to owner or household members"
  on public.conversations for select
  using (
    user_id = auth.uid()
    or (type = 'household' and household_id is not null and public.is_household_member(household_id))
  );
create policy "conversations created by the owner"
  on public.conversations for insert
  with check (
    user_id = auth.uid()
    and (
      type = 'private'
      or (type = 'household' and household_id is not null and public.is_household_member(household_id))
    )
  );
create policy "conversations updated by the owner"
  on public.conversations for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "conversations deleted by the owner"
  on public.conversations for delete
  using (user_id = auth.uid());

-- Messages follow the conversation's visibility.
create policy "messages visible to owner or household members"
  on public.messages for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and c.type = 'household'
        and c.household_id is not null
        and public.is_household_member(c.household_id)
    )
  );
create policy "messages sent by participants"
  on public.messages for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (
          c.user_id = auth.uid()
          or (c.type = 'household'
              and c.household_id is not null
              and public.is_household_member(c.household_id))
        )
    )
  );
create policy "messages updated by the author"
  on public.messages for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "messages deleted by the author"
  on public.messages for delete
  using (user_id = auth.uid());

create policy "working context owned by the user"
  on public.working_contexts for select
  using (user_id = auth.uid());
create policy "working context created by the user"
  on public.working_contexts for insert
  with check (user_id = auth.uid());
create policy "working context updated by the user"
  on public.working_contexts for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "working context deleted by the user"
  on public.working_contexts for delete
  using (user_id = auth.uid());