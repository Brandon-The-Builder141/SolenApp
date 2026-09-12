import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SchedulesPanel } from "@/components/settings/schedules-panel";

it("does not claim no reminders exist before the first server response", () => {
  const html = renderToStaticMarkup(createElement(SchedulesPanel));
  expect(html).toContain("Loading reminders...");
  expect(html).not.toContain("No reminders yet.");
});
