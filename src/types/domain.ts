/**
 * Solen domain types. These mirror the database schema one-to-one where
 * possible and anchor the repository layer and Zod validation schemas.
 * Keep every entity small; business logic lives in services, not here.
 */

// ---- Identity / households ------------------------------------------------

export type HouseholdRole = "owner" | "member";
export type HouseholdMembershipStatus = "active" | "invited" | "left";

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  onboarded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Household {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface HouseholdMember {
  id: string;
  household_id: string;
  user_id: string;
  role: HouseholdRole;
  status: HouseholdMembershipStatus;
  joined_at: string | null;
}

// ---- Conversation ----------------------------------------------------------

export type ConversationType = "private" | "household";
export type MessageRole = "user" | "assistant" | "system" | "tool";
export type MessageStatus = "pending" | "streaming" | "complete" | "error";

export interface Conversation {
  id: string;
  user_id: string;
  household_id: string | null;
  type: ConversationType;
  title: string | null;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MessageRole;
  content: string;
  data: Record<string, unknown> | null;
  pressure_snapshot: PressureSnapshot | null;
  created_at: string;
}

// ---- Pressure -------------------------------------------------------------

export type PressureMode =
  | "conversational"
  | "decompression"
  | "direct"
  | "planning"
  | "supportive"
  | "guided";

export interface PressureScore {
  value: number; // 0..100 (higher = more pressure)
  emotional: number; // 0..100
  task: number;
  time: number;
  physical: number;
  decision_capacity: number; // inverted: higher = lower capacity
  energy: number;
  social: number;
}

export interface PressureSnapshot {
  score: PressureScore;
  mode: PressureMode;
  recorded_at: string;
}

// ---- Memory tiers ---------------------------------------------------------

export type MemoryStatus = "active" | "uncertain" | "superseded" | "rejected";
export type MemorySource =
  | "user"
  | "assistant_observation"
  | "assistant_infer"
  | "import"
  | "correction";
export type PrivacyScope = "private" | "household_shared";
export type MemoryCategory =
  | "preference"
  | "fact"
  | "event"
  | "routine"
  | "goal"
  | "relationship"
  | "identity"
  | "health"
  | "food"
  | "work"
  | "household"
  | "other";

export type EpisodeKind =
  | "conversation"
  | "session"
  | "cooking"
  | "workout"
  | "coding"
  | "routine"
  | "event"
  | "other";

export type EvidenceKind =
  | "explicit_confirmation"
  | "user_statement"
  | "assistant_observation"
  | "import"
  | "correction";

/** What happened. Stored only for meaningful events, never per-message. */
export interface Episode {
  id: string;
  user_id: string;
  kind: EpisodeKind;
  title: string;
  summary: string;
  detail: Record<string, unknown> | null;
  occurred_at: string;
  created_at: string;
}

/** What it means. Requires explicit confirmation or repeated evidence. */
export interface SemanticMemory {
  id: string;
  user_id: string;
  household_id: string | null;
  statement: string;
  category: MemoryCategory;
  source: MemorySource;
  status: MemoryStatus;
  confidence: number; // 0..100
  supporting_episode_ids: string[];
  evidence_count: number;
  first_observed_at: string;
  last_confirmed_at: string;
  privacy_scope: PrivacyScope;
  superseded_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemoryEvidence {
  id: string;
  memory_id: string;
  episode_id: string | null;
  kind: EvidenceKind;
  detail: Record<string, unknown> | null;
  confirmed_at: string;
  created_at: string;
}

export interface MemoryCorrection {
  id: string;
  user_id: string;
  memory_id: string | null;
  old_statement: string;
  new_statement: string | null;
  status_before: MemoryStatus;
  status_after: MemoryStatus;
  replacement_memory_id: string | null;
  reason: string | null;
  created_at: string;
}

// ---- Timers ---------------------------------------------------------------

export type TimerStatus = "running" | "paused" | "completed" | "cancelled";

export interface Timer {
  id: string;
  user_id: string;
  session_id: string | null;
  label: string;
  duration_seconds: number;
  started_at: string | null;
  ends_at: string | null;
  paused_at: string | null;
  remaining_when_paused: number | null; // seconds
  status: TimerStatus;
  completion_message: string | null;
  speak_on_completion: boolean;
  created_at: string;
  updated_at: string;
}

// ---- Guided sessions ------------------------------------------------------

export type SessionType =
  | "cooking"
  | "workout"
  | "coding"
  | "cleaning"
  | "routine"
  | "meal_prep"
  | "custom";

export type SessionStatus = "idle" | "active" | "paused" | "completed" | "cancelled";
export type StepStatus = "waiting" | "current" | "done" | "skipped";

export interface GuidedSession {
  id: string;
  user_id: string;
  household_id: string | null;
  type: SessionType;
  title: string;
  recipe_id: string | null;
  status: SessionStatus;
  current_position: number;
  started_at: string | null;
  ended_at: string | null;
  paused_at: string | null;
  progress: Record<string, unknown> | null;
  parameters: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface SessionStep {
  id: string;
  session_id: string;
  position: number;
  title: string;
  instruction: string;
  duration_seconds: number | null;
  timer_label: string | null;
  help_text: string | null;
  status: StepStatus;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

// ---- Meals / groceries ----------------------------------------------------

export type GroceryStatus =
  | "confirmed_available"
  | "probably_available"
  | "running_low"
  | "out"
  | "unknown";

export interface GroceryItem {
  id: string;
  user_id: string;
  household_id: string | null;
  name: string;
  quantity: string | null;
  status: GroceryStatus;
  category: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Recipe {
  id: string;
  user_id: string;
  household_id: string | null;
  title: string;
  description: string | null;
  servings: number;
  total_minutes: number | null;
  vibes: string[];
  rating: number | null;
  source: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeStep {
  id: string;
  recipe_id: string;
  position: number;
  instruction: string;
  duration_seconds: number | null;
  timer_label: string | null;
  created_at: string;
}

// ---- Progress -------------------------------------------------------------

export interface WeightLog {
  id: string;
  user_id: string;
  logged_on: string;
  weight_kg: number;
  notes: string | null;
  created_at: string;
}

// ---- Parking lot, preferences --------------------------------------------

export type ParkingLotStatus = "open" | "parked" | "done" | "discarded";

export interface ParkingLotItem {
  id: string;
  user_id: string;
  note: string;
  source_conversation_id: string | null;
  status: ParkingLotStatus;
  created_at: string;
}

export type ThemeMode = "light" | "dark" | "system";
export type OrbQuality = "low" | "balanced" | "ultra" | "auto";

export interface UserPreferences {
  id: string;
  user_id: string;
  theme: ThemeMode;
  orb_quality: OrbQuality;
  reduce_motion: boolean;
  public: boolean;
  updated_at: string;
}