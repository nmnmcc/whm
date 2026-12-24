/** What is asked beyond what wsctl knows by itself: made at a product, tried before it is saved, and asked in the store. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";
import type { Page } from "playwright-core";

import { Installation } from "./installation.ts";
import { asked, browsers, listenTo, opened, visitor, wide } from "./person.ts";
import { at, fillCart, Office, services } from "./walk.ts";

const go = (page: Page, address: string) => asked(() => page.goto(at(address), { waitUntil: "networkidle" }));
const follow = (page: Page, name: string) => asked(() => page.getByRole("link", { name, exact: true }).click());
const seen = (page: Page, text: string) => asked(() => page.getByText(text, { exact: true }).first().waitFor());

layer(services, { timeout: "2 minutes", excludeTestServices: true })("Custom fields", (it) => {
  it.effect("are made at a product, asked in the store in their order, and no more once they are off", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const front = page.locator("dialog[open]");
      const inFront = (name: string) => front.locator(`form [name="${name}"]`);
      const send = asked(() => front.locator("form button[type=submit]").click());

      yield* go(page, "/admin/products?search=starter");
      yield* follow(page, "Starter");
      yield* follow(page, "Order fields");
      yield* follow(page, "New field");
      yield* asked(() => inFront("name.en").fill("Room number"));
      assert.strictEqual(yield* asked(() => inFront("key").inputValue()), "room_number");
      yield* asked(() => inFront("shape.pattern").fill("[A-Z][0-9]{3}"));
      const trial = front.getByLabel("Test value");
      yield* asked(() => trial.fill("room 12"));
      yield* asked(() => front.locator("[name=test][aria-invalid=true]").waitFor());
      yield* asked(() => trial.fill("B214"));
      yield* asked(() => front.locator("[name=test][aria-invalid=true]").waitFor({ state: "detached" }));
      yield* send;
      yield* asked(() => page.getByRole("heading", { name: "Room number" }).waitFor());

      yield* follow(page, "New field");
      yield* asked(() => inFront("name.en").fill("Purpose"));
      yield* asked(() => inFront("shape._tag").selectOption({ label: "Choice" }));
      yield* asked(() => inFront("shape.choices.0.text.en").fill("Online shop"));
      yield* asked(() => inFront("shape.choices.0.value").fill("shop"));
      yield* send;
      yield* asked(() => page.getByRole("heading", { name: "Purpose" }).waitFor());

      // What the form holds is seen below it as the store will show it.
      const required = page.getByRole("switch", { name: "Required", exact: true });
      yield* asked(() => required.click());
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* seen(page, "Saved");
      yield* asked(() => page.getByRole("button", { name: "Move Purpose up" }).click());
      yield* asked(() => page.locator(".order-place", { hasText: "1" }).waitFor());

      const { url } = yield* Installation;
      const store = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      /** The names of the fields at the checkout, once those of the product are there. */
      const inStore = Effect.gen(function* () {
        yield* go(store, "/checkout");
        yield* asked(() => store.getByLabel("Room number").waitFor());
        const labels = yield* asked(() => store.locator("main .field-label").allInnerTexts());
        return Array.filter(labels, (label) => /^(Room number|Purpose)/u.test(label));
      });
      yield* go(store, "/store");
      yield* fillCart(store);
      const first = yield* inStore;
      assert.lengthOf(first, 2);
      assert.match(first[0] ?? "", /^Purpose$/u);
      assert.match(first[1] ?? "", /^Room number.*optional/u);

      yield* go(page, "/admin/custom-fields?of=Product");
      yield* asked(() => page.getByRole("switch", { name: "Purpose: In use" }).click());
      yield* seen(page, "Field not in use");
      assert.lengthOf(yield* inStore, 1);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
