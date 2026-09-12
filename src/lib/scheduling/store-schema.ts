import { z } from "zod";
import { RECURRENCES, validTimezone } from "./local-calendar";

const timestamp = z.number().finite().refine((value) => !Number.isNaN(new Date(value).getTime()), "Invalid timestamp");
const label = z.string().trim().min(1);
export const storedScheduleSchema = z.object({
  id: label,
  title: label,
  details: z.string().optional(),
  nextFireAtMs: timestamp,
  recurrence: z.enum(RECURRENCES),
  timezone: label.refine(validTimezone, "Invalid timezone"),
  createdAtMs: timestamp,
  updatedAtMs: timestamp,
  active: z.boolean(),
}).passthrough();

export const scheduleStoreSchema = z.object({
  items: z.array(storedScheduleSchema),
  pendingNotifications: z.array(z.object({ item: storedScheduleSchema, firedAtMs: timestamp })).optional(),
}).passthrough();

export const notificationStoreSchema = z.object({
  notifications: z.array(z.object({
    id: label,
    scheduleId: label,
    title: label,
    summary: z.string(),
    recurrence: z.enum(RECURRENCES),
    firedAtMs: timestamp,
    readAtMs: timestamp.nullable(),
  }).passthrough()),
}).passthrough();
