export const CATEGORY_LABELS: Record<string, string> = {
  preference: "Preference",
  fact: "Fact",
  event: "Event",
  routine: "Routine",
  goal: "Goal",
  relationship: "Relationship",
  identity: "Identity",
  health: "Health",
  food: "Food",
  work: "Work",
  household: "Household",
  other: "Other",
};

export const SOURCE_LABELS: Record<string, string> = {
  user: "You said",
  assistant_observation: "Solen noticed",
  assistant_infer: "Solen inferred",
  correction: "Corrected",
  import: "Imported",
};

export const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  uncertain: "Uncertain",
  superseded: "Superseded",
  rejected: "Rejected",
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
