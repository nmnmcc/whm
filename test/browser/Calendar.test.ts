/** The calendar: how staff write an event down, move it with the mouse, take that back, publish it, and subscribe. */
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Schema, String } from "effect";

import { open, signIn } from "#demo/Browser";
import { staffEmail } from "#demo/Sample";
import * as CalendarDate from "#domain/CalendarDate";

import { Installation } from "./installation.ts";
import { asked, cutOff, listenTo, narrow, obstacles, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The calendar", (it) => {
  it.effect("has an event that is dragged to another time, and that customers read of once it is published", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const form = page.getByRole("dialog", { name: /event$/ });
      const toast = page.locator(".toasts .toast");

      yield* asked(() => page.goto(at("/admin/calendar"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "New event" }).click());
      yield* asked(() => form.getByLabel("Title", { exact: true }).fill("Swap the disks"));
      yield* asked(() => form.getByLabel("Start time").fill("10:00"));
      yield* asked(() => form.getByLabel("End time").fill("11:30"));
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() =>
        page
          .locator(".calendar")
          .getByRole("link", { name: /Swap the disks/ })
          .waitFor(),
      );

      yield* asked(() => page.getByRole("link", { name: "Week", exact: true }).click());
      const hours = page.locator(".calendar-hours");
      const event = page.getByRole("link", { name: /Swap the disks/ });
      const swap = hours.getByRole("link", { name: /Swap the disks/ });
      yield* asked(() => swap.waitFor());
      const columns = hours.locator("td");
      const own = columns.filter({ has: event });
      const today = yield* asked(() =>
        own.evaluate((cell) => Array.from(cell.parentElement?.children ?? []).indexOf(cell)),
      );
      const goal = today === 1 ? 1 : 0;
      const afternoon = hours.locator("th > span").filter({ hasText: /^2:00\spm$/iu });
      const top = yield* asked(() =>
        afternoon.evaluate((label) => (label instanceof HTMLElement ? label.offsetTop : 0)),
      );
      yield* asked(() => swap.dragTo(columns.nth(goal), { targetPosition: { x: 30, y: top + 4 } }));
      yield* asked(() => toast.filter({ hasText: /Moved to .*2:00\spm/iu }).waitFor());
      yield* asked(() =>
        columns
          .nth(goal)
          .getByRole("link", { name: /Swap the disks/ })
          .waitFor(),
      );
      yield* asked(() => toast.getByRole("button", { name: "Undo" }).waitFor());
      yield* asked(() => page.keyboard.press("z"));
      yield* asked(() => toast.filter({ hasText: "Undone" }).waitFor());
      yield* asked(() =>
        columns
          .nth(today - 1)
          .getByRole("link", { name: /Swap the disks/ })
          .waitFor(),
      );
      assert.strictEqual(
        yield* asked(() =>
          columns
            .nth(goal)
            .getByRole("link", { name: /Swap the disks/ })
            .count(),
        ),
        0,
      );

      yield* asked(() => swap.click());
      yield* asked(() => form.getByLabel("Details").fill("The mail may be slow for some minutes."));
      const publish = form.getByLabel("Publish under “Network status”");
      assert.strictEqual(yield* asked(() => publish.count()), 0);
      yield* asked(() => form.getByLabel("Server").selectOption({ index: 1 }));
      yield* asked(() => publish.check());
      yield* asked(() => form.getByRole("button", { name: "Save" }).click());
      yield* asked(() => form.waitFor({ state: "detached" }));
      yield* settled(page);

      yield* asked(() => page.setViewportSize(narrow));
      yield* settled(page);
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      yield* settled(page);
      yield* asked(() =>
        page
          .locator(".calendar-days")
          .getByRole("link", { name: /Swap the disks/ })
          .click(),
      );
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Swap the disks" }).waitFor());
      yield* asked(() => page.getByText("The mail may be slow for some minutes.").waitFor());
      assert.deepStrictEqual(problems, []);
    }),
  );

  it.effect("shows what is late so that everybody can read it", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const { staff } = yield* open(url).pipe(Effect.tap((api) => signIn(api, "staff", staffEmail)));
      const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
      const late = CalendarDate.addDays(today, -3);
      yield* staff.planning.addTodo({
        payload: { title: "Call the data centre", text: "", dueOn: late, assigneeId: null, about: null, steps: [] },
      });
      const page = yield* opened(yield* Office);
      yield* Effect.forEach(["month", "week"], (view) =>
        Effect.gen(function* () {
          yield* asked(() => page.setViewportSize(wide));
          yield* asked(() => page.goto(at(`/admin/calendar?view=${view}&day=${late}`), { waitUntil: "networkidle" }));
          yield* settled(page);
          yield* asked(() => page.locator("a.late", { hasText: "Call the data centre" }).first().waitFor());
          assert.deepStrictEqual(yield* obstacles(page), []);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("is read by other programs at an address, until that is revoked", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/calendar"), { waitUntil: "networkidle" }));
      const revoke = page.getByRole("button", { name: "Revoke address" });
      assert.strictEqual(yield* asked(() => revoke.count()), 0);
      const [answer] = yield* Effect.all(
        [
          asked(() =>
            page.waitForResponse((one) => String.endsWith("/calendar-address")(one.url()) && one.status() === 200),
          ),
          asked(() => page.getByRole("button", { name: "Show" }).click()),
        ],
        { concurrency: "unbounded" },
      );
      const { href } = yield* Schema.decodeUnknownEffect(Schema.Struct({ href: Schema.String }))(
        yield* asked(() => answer.json()),
      );
      const statusOf = Effect.map(
        asked(() => page.request.get(href)),
        (calendar) => calendar.status(),
      );
      assert.strictEqual(yield* statusOf, 200);
      yield* asked(() => page.getByText(href, { exact: true }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Copy" }).waitFor());
      yield* asked(() => page.getByText("Readable without signing in").waitFor());

      yield* asked(() => revoke.click());
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "Revoke address" }).click());
      yield* asked(() => revoke.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => page.getByText(href, { exact: true }).count()), 0);
      yield* asked(() => page.getByRole("button", { name: "Show" }).waitFor());
      assert.strictEqual(yield* statusOf, 404);
      assert.deepStrictEqual(problems, []);
    }),
  );
});
