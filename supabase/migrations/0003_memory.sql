-- ============================================================================
-- Solen — 0003 memory system
-- Episodic (what happened), Semantic (what it means), plus evidence,
-- corrections, and imports. Provenance-first design.
-- ============================================================================

create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.episode_kind not null default 'event',
  title text not null,
  summary text not null,
  detail jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index episodes_user_created_idx on public.episodes (user_id, created_at desc);
create index episodes_kind_idx on public.episodes (user_id, kind);

create table public.semantic_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  statement text not null,
  category public.memory_category not null default 'fact',
  source public.memory_source not null default 'user',
  status public.memory_status not null default 'active',
  confidence smallint not null default 50 check (confidence between 0 and 100),
  supporting_episode_ids uuid[] not null default '{}',
  evidence_count int not null default 1 check (evidence_count >= 0),
  first_observed_at timestamptz not null default now(),
  last_confirmed_at timestamptz,
  privacy_scope public.privacy_scope not null default 'private',
  superseded_by uuid references public.semantic_memories (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger semantic_memories_updated_at before update on public.semantic_memories
  for each row execute function public.set_updated_at();

create index semantic_memories_user_status_idx
  on public.semantic_memories (user_id, status);
create index semantic_memories_user_category_idx
  on public.semantic_memories (user_id, category);
create index semantic_memories_user_evidence_idx
  on public.semantic_memories (user_id, evidence_count desc);
create index semantic_memories_user_confirmed_idx
  on public.semantic_memories (user_id, last_confirmed_at desc);

create table public.memory_evidence (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.semantic_memories (id) on delete cascade,
  episode_id uuid references public.episodes (id) on delete set null,
  kind public.evidence_kind not null,
  detail jsonb,
  confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index memory_evidence_memory_idx on public.memory_evidence (memory_id);
create index memory_evidence_episode_idx on public.memory_evidence (episode_id);

-- Corrections are append-only: old truth, new truth, who changed it, when.
create table public.memory_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  memory_id uuid references public.semantic_memories (id) on delete set null,
  old_statement text not null,
  new_statement text,
  status_before public.memory_status not null,
  status_after public.memory_status not null,
  replacement_memory_id uuid references public.semantic_memories (id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create index memory_corrections_memory_idx on public.memory_corrections (memory_id, created_at);
create index memory_corrections_user_idx on public.memory_corrections (user_id, created_at desc);

create table public.memory_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null,
  status text not null default 'uploaded' check (status in ('uploaded', 'processing', 'complete', 'partial', 'failed')),
  imported_count int not null default 0,
  error jsonb,
  created_at timestamptz not null default now()
);

create index memory_imports_user_idx on public.memory_imports (user_id, created_at desc);

alter table public.episodes enable row level security;
alter table public.semantic_memories enable row level security;
alter table public.memory_evidence enable row level security;
alter table public.memory_corrections enable row level security;
alter table public.memory_imports enable row level security;

-- Episodes are private to their owner.
create policy "episodes visible to the owner"
  on public.episodes for select using (user_id = auth.uid());
create policy "episodes created by the owner"
  on public.episodes for insert with check (user_id = auth.uid());
create policy "episodes updated by the owner"
  on public.episodes for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "episodes deleted by the owner"
  on public.episodes for delete using (user_id = auth.uid());

-- Semantic memories: owner always; shared memories also visible to household members.
create policy "memories visible to owner or household members"
  on public.semantic_memories for select
  using (
    user_id = auth.uid()
    or (privacy_scope = 'household_shared'
        and household_id is not null
        and public.is_household_member(household_id))
  );
create policy "memories created by the owner"
  on public.semantic_memories for insert
  with check (
    user_id = auth.uid()
    and (
      privacy_scope = 'private'
      or (household_id is not null and public.is_household_member(household_id))
    )
  );
create policy "memories updated by the owner"
  on public.semantic_memories for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "memories deleted by the owner"
  on public.semantic_memories for delete
  using (user_id = auth.uid());

create policy "evidence visible with the memory"
  on public.memory_evidence for select
  using (
    exists (
      select 1 from public.semantic_memories m
      where m.id = memory_id
        and (
          m.user_id = auth.uid()
          or (m.privacy_scope = 'household_shared'
              and m.household_id is not null
              and public.is_household_member(m.household_id))
        )
    )
  );
create policy "evidence created by the memory owner"
  on public.memory_evidence for insert
  with check (
    exists (
      select 1 from public.semantic_memories m
      where m.id = memory_id and m.user_id = auth.uid()
    )
  );
create policy "evidence deleted by the memory owner"
  on public.memory_evidence for delete
  using (
    exists (
      select 1 from public.semantic_memories m
      where m.id = memory_id and m.user_id = auth.uid()
    )
  );

create policy "corrections visible to the owner"
  on public.memory_corrections for select using (user_id = auth.uid());
create policy "corrections created by the owner"
  on public.memory_corrections for insert with check (user_id = auth.uid());
create policy "corrections deleted by the owner"
  on public.memory_corrections for delete using (user_id = auth.uid());

create policy "imports visible to the owner"
  on public.memory_imports for select using (user_id = auth.uid());
create policy "imports created by the owner"
  on public.memory_imports for insert with check (user_id = auth.uid());
create policy "imports updated by the owner"
  on public.memory_imports for update using (user_id = auth.uid()) with check (user_id = auth.uid());