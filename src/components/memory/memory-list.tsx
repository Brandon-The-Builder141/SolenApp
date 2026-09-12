import type { SemanticMemory } from "@/types/domain";
import { MemoryCard } from "@/components/memory/memory-card";

export function MemoryList({ memories }: { memories: SemanticMemory[] }) {
  if (memories.length === 0) {
    return null;
  }
  return (
    <ul className="space-y-3">
      {memories.map((memory) => (
        <li key={memory.id}>
          <MemoryCard memory={memory} />
        </li>
      ))}
    </ul>
  );
}
