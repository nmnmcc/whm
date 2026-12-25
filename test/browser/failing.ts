/** A service in the sample that could not be set up, for the pages that say why and what can be done. */
import { assert } from "@effect/vitest";
import { Effect, Schedule, Schema } from "effect";
import type { BrowserContext } from "playwright-core";

import { asked } from "./person.ts";
import { at, firstOf } from "./walk.ts";

const WithProduct = Schema.Struct({ item: Schema.Struct({ productId: Schema.String }) });

/** Orders and accepts a service for the first customer who is found, under the name of another account at its server. */
export const failedSetup = Effect.fn("failedSetup")(function* (
  office: BrowserContext,
  { customer, domain }: { readonly customer: string; readonly domain: string },
) {
  const post = Effect.fnUntraced(function* (address: string, data: object) {
    const headers = { "sec-fetch-site": "same-origin" };
    const answer = yield* asked(() => office.request.post(at(`/api/staff/${address}`), { headers, data }));
    assert.isTrue(answer.ok(), yield* asked(() => answer.text()));
  });
  const { id: customerId } = yield* firstOf(office, `customers?search=${customer}`);
  const { id: other } = yield* firstOf(office, "services?search=hanako.example");
  const like = yield* asked(() => office.request.get(at(`/api/staff/services/${other}`)));
  const { item } = yield* Schema.decodeUnknownEffect(WithProduct)(yield* asked(() => like.json()));
  const product = {
    productId: item.productId,
    parentId: null,
    quantity: 1,
    cycle: "monthly",
    choices: [],
    addons: [],
    fees: null,
  };
  yield* post(`customers/${customerId}/orders`, {
    cart: { products: [{ ...product, domain }], domains: [], reduction: null },
    registrant: null,
    gateway: null,
    notes: "",
    isAccepted: false,
    isConfirmed: false,
    invoicing: "silent",
  });
  const { id } = yield* firstOf(office, `services?search=${domain}`);
  const order = yield* firstOf(office, `orders?search=${domain}`);
  // The name is that of another account there.
  const chosen = { id, isSetUp: true, isWelcomed: false, serverId: null, username: "toechter" };
  yield* post(`orders/${order.id}/acceptance`, { services: [chosen], domains: [] });
  const failed = yield* firstOf(office, `services?search=${domain}&status=failed`).pipe(
    Effect.retry({ schedule: Schedule.spaced("200 millis"), times: 50 }),
  );
  return { ...failed, orderId: order.id };
});
