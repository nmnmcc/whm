/** How staff enter what a server has and no record here knows, in one table with whatever they add. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted } from "effect";

import { owing } from "./owing.ts";
import { asked, cutOff, listenTo, narrow, obstacles, opened, settled, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("What nobody has entered yet", (it) => {
  it.effect("is added by hand, hidden, shown again, and becomes a service of a customer", () =>
    Effect.gen(function* () {
      const { id, staff } = yield* owing({ name: "Chorverein Harmonie", email: "choir@example.com" }, []);
      // Another server that leads to the same machine, whose account nobody has entered there.
      const first = yield* Effect.orDie(
        Effect.flatMap(staff.setup.servers(), (all) => Effect.fromOption(Array.head(all))),
      );
      const added = yield* staff.setup.addServer({
        payload: { ...first, name: "Tokyo 2", secret: Redacted.make("a token") },
      });
      const { trouble } = yield* staff.setup.serverConnection({ params: { id: added } });
      if (trouble?.certificate !== undefined && trouble.certificate !== null) {
        yield* staff.setup.trustCertificate({ params: { id: added }, payload: { certificate: trouble.certificate } });
      }
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/services"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("link", { name: "Enter services and domains" }).click());
      yield* asked(() => main.getByRole("heading", { level: 1, name: "Enter services and domains" }).waitFor());
      yield* settled(page);
      const { found } = yield* staff.unentered.find();
      assert.isNotEmpty(found);

      const form = main.locator("form");
      const enter = form.getByRole("button", { name: /^Enter \d/ });
      const last = form.locator("tbody tr").last();
      /** Says of the last row whose it is, what it is and what it costs. */
      const say = Effect.gen(function* () {
        yield* asked(() => last.getByRole("combobox", { name: "Customer" }).fill("Chorverein"));
        yield* asked(() => page.getByRole("option", { name: /Chorverein/ }).click());
        yield* asked(() => last.getByLabel("Product").selectOption({ index: 1 }));
        yield* asked(() => last.getByLabel("Price").fill("5"));
      });
      assert.isTrue(yield* asked(() => enter.isDisabled()));
      yield* asked(() => form.getByRole("button", { name: "Add row" }).click());
      yield* say;
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => form.getByRole("switch", { name: "Hide the others" }).check());
      yield* asked(() => enter.click());
      yield* asked(() => page.getByText("1 item entered").waitFor());
      yield* asked(() => main.getByRole("heading", { level: 2, name: "Hidden" }).waitFor());
      assert.isEmpty((yield* staff.unentered.find()).found);

      yield* asked(() => main.getByRole("button", { name: "Show again" }).first().click());
      yield* asked(() => form.locator("tbody tr").getByRole("checkbox").last().check());
      yield* say;
      yield* asked(() => enter.click());
      yield* asked(() => form.locator("tbody tr").waitFor({ state: "detached" }));
      const { entries } = yield* staff.staffServices.list({ query: { customerId: id } });
      assert.lengthOf(entries, 2);
      assert.lengthOf(
        Array.filter(entries, ({ server }) => server !== null),
        1,
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
