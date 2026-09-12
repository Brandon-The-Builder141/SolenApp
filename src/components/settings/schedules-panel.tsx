"use client";

import { CalendarClock, Plus, RefreshCw, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RECURRENCES, type Recurrence } from "@/lib/scheduling/local-calendar";

interface ScheduleDto {
  id: string;
  title: string;
  details: string | null;
  nextFireAtMs: number;
  recurrence: Recurrence;
  timezone: string;
  active: boolean;
  summary: string;
}

interface SchedulesResponse {
  schedules?: ScheduleDto[];
  schedule?: ScheduleDto;
  error?: string;
}

const DEFAULT_TIMEZONE = "America/New_York";

export function SchedulesPanel() {
  const [schedules, setSchedules] = useState<ScheduleDto[]>([]);
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("+30m");
  const [details, setDetails] = useState("");
  const [recurrence, setRecurrence] = useState<Recurrence>("once");
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const activeCount = useMemo(() => schedules.filter((item) => item.active).length, [schedules]);

  async function loadSchedules() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      const response = await fetch("/api/schedules", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as SchedulesResponse;
      if (!response.ok) throw new Error(data.error ?? "Could not load reminders.");
      if (!Array.isArray(data.schedules)) throw new Error("Invalid reminder list response.");
      setSchedules(data.schedules);
      setLoaded(true);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load reminders.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadSchedules(), 0);
    const refresh = () => {
      if (document.visibilityState === "visible") void loadSchedules();
    };
    window.addEventListener("focus", refresh);
    const interval = window.setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  async function createSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setNotice(null);

    try {
      const response = await fetch("/api/schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          when,
          details: details.trim() || undefined,
          recurrence,
          timezone,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as SchedulesResponse;
      if (!response.ok) throw new Error(data.error ?? "Could not create reminder.");
      setSchedules((current) =>
        [...current, data.schedule!].sort((a, b) => a.nextFireAtMs - b.nextFireAtMs)
      );
      setTitle("");
      setDetails("");
      setWhen("+30m");
      setRecurrence("once");
      setNotice("Reminder added.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create reminder.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function cancelSchedule(id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setNotice(null);

    try {
      const response = await fetch("/api/schedules", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await response.json().catch(() => ({}))) as SchedulesResponse;
      if (!response.ok) throw new Error(data.error ?? "Could not cancel reminder.");
      setSchedules((current) => current.filter((item) => item.id !== id));
      setNotice("Reminder cancelled.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not cancel reminder.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <Card className="overflow-hidden bg-card/58 shadow-2xl shadow-black/20 backdrop-blur-xl">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="size-5 text-primary" />
            Schedules
          </CardTitle>
          <CardDescription>
            Local reminders stored on this machine. Solen checks them while the app is open.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadSchedules}
          disabled={pending}
          className="gap-1.5"
        >
          <RefreshCw className="size-4" />
          Refresh
        </Button>
      </CardHeader>
      <CardContent className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <form
          onSubmit={createSchedule}
          className="space-y-3 rounded-xl bg-white/[0.055] p-4 ring-1 ring-white/12"
        >
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="schedule-title">
              Reminder
            </label>
            <Input
              id="schedule-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Take meds"
              required
            />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="schedule-when">
              When
            </label>
            <Input
              id="schedule-when"
              value={when}
              onChange={(event) => setWhen(event.target.value)}
              placeholder="+30m or 2026-09-05 14:30"
              required
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-2">
              <label className="text-sm font-medium">Repeats</label>
              <Select
                value={recurrence}
                onValueChange={(value) => setRecurrence(value as Recurrence)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECURRENCES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium" htmlFor="schedule-timezone">
                Timezone
              </label>
              <Input
                id="schedule-timezone"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="schedule-details">
              Details
            </label>
            <Textarea
              id="schedule-details"
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder="Optional note"
              rows={3}
            />
          </div>
          <Button
            type="submit"
            disabled={pending || !title.trim() || !when.trim()}
            className="w-full gap-1.5"
          >
            <Plus className="size-4" />
            Add Reminder
          </Button>
          {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
        </form>

        <div className="min-h-48 rounded-xl bg-white/[0.045] p-4 ring-1 ring-white/12">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Active</h3>
            <span className="rounded-full bg-white/[0.08] px-2.5 py-1 text-xs text-muted-foreground ring-1 ring-white/12">
              {loaded ? activeCount : "..."}
            </span>
          </div>
          {loadError ? <p role="alert" className="mb-2 text-sm text-destructive">{loadError} {loaded ? "The list may be out of date." : ""}</p> : null}
          {!loaded ? (
            <p role="status" className="py-8 text-center text-sm text-muted-foreground">{loadError ? "Reminders unavailable." : "Loading reminders..."}</p>
          ) : schedules.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-white/14 text-center text-sm text-muted-foreground">
              No reminders yet.
            </div>
          ) : (
            <div className="space-y-2">
              {schedules.map((item) => (
                <article
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg bg-black/18 p-3 ring-1 ring-white/10"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{item.title}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.summary}</p>
                    {item.details ? (
                      <p className="mt-2 break-words text-xs leading-5 text-muted-foreground">
                        {item.details}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Cancel ${item.title}`}
                    title={`Cancel ${item.title}`}
                    onClick={() => cancelSchedule(item.id)}
                    disabled={pending}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </article>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
