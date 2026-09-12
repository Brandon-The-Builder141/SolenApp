-- ============================================================================
-- Solen — 0008 memory pinning
-- Pins are a lightweight UI affordance, not a new memory tier.
-- ============================================================================

alter table public.semantic_memories
  add column if not exists pinned_at timestamptz;

create index if not exists semantic_memories_user_pinned_idx
  on public.semantic_memories (user_id)
  where pinned_at is not null;