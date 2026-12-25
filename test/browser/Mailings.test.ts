/** How staff send a mail to many, and what holds one back that is not as they mean it. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import { asked, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("A campaign", (it) => {
  it.effect("goes out as it is saved, to those who are not left out, and can be taken back until it begins", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const inFront = page.locator("dialog[open]");
      const send = page.locator(".head").getByRole("link", { name: /^Send \d+ e-mail/u });
      const figure = (name: string) => page.locator(".figures > div").filter({ hasText: name }).getByRole("link");
      const isGone = asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.goto(at("/admin/mailing"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "New data centre" }).click());
      yield* asked(() => send.waitFor());

      // The old text would go out, so nothing does until the new one is saved.
      yield* asked(() => page.getByLabel("Internal name").fill("Works in January"));
      yield* asked(() => send.waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { name: "Works in January", level: 1 }).waitFor());
      yield* asked(() => send.waitFor());

      // The only one whom the conditions mean is left out by hand, and taken in again.
      yield* asked(() => figure("Recipients").click());
      yield* asked(() => inFront.getByRole("button", { name: "Leave out" }).click());
      yield* asked(() => inFront.getByRole("link", { name: "Left out 1" }).click());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      assert.strictEqual(yield* asked(() => send.count()), 0);
      yield* asked(() => inFront.getByRole("button", { name: "Take in again" }).click());
      yield* asked(() => inFront.getByRole("link", { name: "Left out 0" }).waitFor());
      yield* asked(() => page.keyboard.press("Escape"));
      yield* isGone;

      yield* asked(() => send.click());
      yield* asked(() => inFront.getByText("Your site moves to a faster data centre").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Send 1 e-mail" }).click());
      yield* asked(() => page.getByRole("button", { name: "Back to draft" }).click());
      yield* asked(() => send.waitFor());
      yield* asked(() => page.getByLabel("Internal name").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
