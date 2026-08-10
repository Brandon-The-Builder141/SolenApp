-- ============================================================================
-- Solen — 0007 grants + search infrastructure
-- pg_trgm enables fast substring/fuzzy statement search. pgvector enables
-- embedding retrieval later; every guarded block degrades gracefully so the
-- schema stays valid even where the extension is unavailable.
-- ============================================================================

grant usage on schema public to anon, authenticated;
grant execute on function public.set_updated_at() to anon, authenticated;
grant execute on function public.is_household_member(uuid) to anon, authenticated;

-- Search index on memory statements (trigram similarity + substring).
do $$
begin
  create extension if not exists pg_trgm;
exception when others then
  null;
end;
$$;

do $$
begin
  if exists (
    select 1 from pg_extension where extname = 'pg_trgm'
  ) then
    create index if not exists semantic_memories_statement_trgm_idx
      on public.semantic_memories
      using gin (statement gin_trgm_ops);
  end if;
exception when others then
  null;
end;
$$;

-- Embeddings: pgvector-ready but optional. The application reads/writes the
-- embedding column only through repository code that tolerates its absence.
do $$
begin
  create extension if not exists vector;
exception when others then
  null;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'vector') then
    alter table public.semantic_memories
      add column if not exists embedding vector(1536);
  end if;
exception when others then
  null;
end;
$$;

do $$
begin
  if exists (
    select 1 from pg_extension where extname = 'vector'
    and exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'semantic_memories'
        and column_name = 'embedding')
  ) then
    create index if not exists semantic_memories_embedding_idx
      on public.semantic_memories
      using hnsw (embedding vector_cosine_ops);
  end if;
exception when others then
  null;
end;
$$;