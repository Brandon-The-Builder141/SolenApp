import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "@/app/api/schedules/route";
import { POST as TICK } from "@/app/api/schedules/tick/route";
import { POST as DRAIN_NOTIFICATIONS } from "@/app/api/schedules/notifications/route";

const STORE_DIR = path.join(process.cwd(), ".solen-test", "schedules-api");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-05T12:00:00.000Z"));
  process.env.SOLEN_SCHEDULE_STORE_DIR = STORE_DIR;
  await mkdir(STORE_DIR, { recursive: true });
});

afterEach(async () => {
  vi.useRealTimers();
  await rm(STORE_DIR, { recursive: true, force: true });
});

function request(body: unknown) {
  return new Request("http://localhost/api/schedules", {
    method: "POST",
    body: JSON.stringify(body),
  }) as Parameters<typeof POST>[0];
}

describe("/api/schedules", () => {
  it("creates, lists, and cancels a local reminder", async () => {
    const created = await POST(
      request({
        title: "Check laundry",
        when: "+30m",
        recurrence: "once",
        timezone: "America/New_York",
      })
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.schedule.title).toBe("Check laundry");

    const listed = await GET();
    const listedBody = await listed.json();
    expect(listedBody.schedules).toHaveLength(1);

    const cancelled = await DELETE(
      new Request("http://localhost/api/schedules", {
        method: "DELETE",
        body: JSON.stringify({ id: createdBody.schedule.id }),
      }) as Parameters<typeof DELETE>[0]
    );
    expect(cancelled.status).toBe(200);

    const listedAgain = await GET();
    const listedAgainBody = await listedAgain.json();
    expect(listedAgainBody.schedules).toHaveLength(0);
  });

  it("rejects invalid schedule payloads", async () => {
    const response = await POST(request({ title: "", when: "" }));

    expect(response.status).toBe(400);
  });

  it("queues fired reminders for the UI to drain later", async () => {
    await POST(
      request({
        title: "Check laundry",
        when: "+1m",
        recurrence: "once",
        timezone: "America/New_York",
      })
    );

    vi.setSystemTime(new Date("2026-09-05T12:02:00.000Z"));
    const ticked = await TICK();
    const tickedBody = await ticked.json();
    const drained = await DRAIN_NOTIFICATIONS();
    const drainedBody = await drained.json();
    const drainedAgain = await DRAIN_NOTIFICATIONS();
    const drainedAgainBody = await drainedAgain.json();

    expect(tickedBody.fired).toHaveLength(1);
    expect(tickedBody.notifications).toHaveLength(1);
    expect(drainedBody.notifications).toHaveLength(1);
    expect(drainedBody.notifications[0].title).toBe("Check laundry");
    expect(drainedAgainBody.notifications).toEqual([]);
  });
});
