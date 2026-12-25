/** A service in the sample that could not be set up, for the pages that say why and what can be done. */
import { assert } from "@effect/vitest";
import { Effect, Schedule, Schema } from "effect";
import type { BrowserContext } from "playwright-core";

import { asked } from "./person.ts";
import { at, firstOf } from "./walk.ts";

const WithProduct = Schema.Struct({ item: Schema.Struct({ productId: Schema.String }) });

/** Has staff do something with the API, and stops the test if they may not. */
const posted = Effect.fnUntraced(function* (office: BrowserContext, address: string, data: object) {
  const headers = { "sec-fetch-site": "same-origin" };
  const answer = yield* asked(() => office.request.post(at(`/api/staff/${address}`), { headers, data }));
  assert.isTrue(answer.ok(), yield* asked(() => answer.text()));
});

/** Takes an order back, so that nobody else meets it. */
export const refused = (office: BrowserContext, orderId: string) =>
  posted(office, `orders/${orderId}/refusal`, {
    reason: "duplicate",
    money: "keep",
    message: "",
    isMailed: false,
    endsRunning: false,
  });

/** Orders a service at a panel for the first customer who is found. The order waits for staff, and nobody has paid it. */
export const placedOrder = Effect.fn("placedOrder")(function* (
  office: BrowserContext,
  { customer, domain }: { readonly customer: string; readonly domain: string },
) {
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
  yield* posted(office, `customers/${customerId}/orders`, {
    cart: { products: [{ ...product, domain }], domains: [], reduction: null },
    registrant: null,
    gateway: null,
    notes: "",
    isAccepted: false,
    isConfirmed: false,
    invoicing: "silent",
  });
  const service = yield* firstOf(office, `services?search=${domain}`);
  const order = yield* firstOf(office, `orders?search=${domain}`);
  return { serviceId: service.id, orderId: order.id };
});

/** The same, accepted, under the name of another account at its server. */
export const failedSetup = Effect.fn("failedSetup")(function* (
  office: BrowserContext,
  asking: { readonly customer: string; readonly domain: string },
) {
  const { orderId, serviceId } = yield* placedOrder(office, asking);
  const chosen = {
    id: serviceId,
    waitsFor: "acceptance",
    isWelcomed: false,
    serverId: null,
    packageName: null,
    language: null,
    username: "toechter",
  };
  yield* posted(office, `orders/${orderId}/acceptance`, { services: [chosen], domains: [] });
  const failed = yield* firstOf(office, `services?search=${asking.domain}&status=failed`).pipe(
    Effect.retry({ schedule: Schedule.spaced("200 millis"), times: 50 }),
  );
  return { ...failed, orderId };
});
