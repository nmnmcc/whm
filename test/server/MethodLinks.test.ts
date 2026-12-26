/** Links with which somebody leaves a payment method for a customer, as staff have asked them for. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Option, pipe, Redacted, Ref, String, Struct } from "effect";
import { HttpEffect } from "effect/http";

import * as Amount from "#domain/Amount";
import type { CustomerId } from "#domain/Ids";
import type { MethodLinkInput } from "#domain/MethodLinks";
import { GatewayName } from "#domain/Modules";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Charging from "#server/Charging";
import { Database } from "#server/database/Database";
import * as Erasure from "#server/Erasure";
import { Backend } from "#server/http/Backend";
import * as Invoices from "#server/Invoices";
import * as MethodLinks from "#server/MethodLinks";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, ofAccount } from "#server/Operation";
import * as Payments from "#server/Payments";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(Post.layer));

const stripe = GatewayName.make("stripe");

const invoiceFor = (customerId: CustomerId, amount: number) =>
  World.onAccount(
    customerId,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
      due: World.begin,
    }),
  );

const send = (customerId: CustomerId, values: Partial<MethodLinkInput> = {}) =>
  World.onAccount(
    customerId,
    MethodLinks.send({
      to: { _tag: "Owner" },
      days: 7,
      gateways: [stripe],
      invoices: [],
      isFirst: true,
      isAutomatic: true,
      ...values,
    }),
  );

/** What the address in a mail ends with. */
const linkIn = (text: string) =>
  Redacted.make(
    Option.getOrThrow(
      Option.flatMap(String.match(/https:\/\/my\.example\/payment-method\/([\w-]+)/u)(text), Array.get(1)),
    ),
  );

/** What the last mail lets its reader in with. */
const lastToken = Effect.gen(function* () {
  yield* Post.send;
  const { text } = yield* known(Effect.map(Post.letters, (all) => all.at(-1)));
  return linkIn(text);
});

const look = (token: Redacted.Redacted) => inquiry(MethodLinks.look(token));
const begin = (token: Redacted.Redacted) =>
  MethodLinks.begin(token, stripe).pipe(Effect.provideService(Actor, { _tag: "Guest", ip: "192.0.2.7" }));

/** Where somebody comes back to from the provider, with the note of their visit, and where that leads them. */
const back = Effect.fnUntraced(function* (token: Redacted.Redacted, note: string | null, search = "?session=tok_1") {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const url = new URL(`/api/method-links/${Redacted.value(token)}/return/stripe${search}`, "https://my.example");
  const cookie: Record<string, string> = note === null ? {} : { cookie: `__Host-wsctl-keeping=${note}` };
  const { headers, status } = yield* Effect.promise(() => handle(new Request(url, { headers: cookie }), context));
  return { status, outcome: pipe(headers.get("location") ?? "", String.split("kept="), Array.lastNonEmpty) };
});

const methodsOf = (customerId: CustomerId) => inquiry(ofAccount(customerId)(Payments.methods));

const statusesOf = (customerId: CustomerId) =>
  Database.use(({ read }) =>
    Effect.map(
      read.query.invoices.findMany({ where: { customerId }, orderBy: { id: "asc" } }),
      Array.map(Struct.get("status")),
    ),
  );

layer(services, { buildPerTest: true })("A link for a payment method", (test) => {
  test.effect("goes to whom staff choose, says what is charged, and takes the place of the one before", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: contact } = yield* Desk.addContact(id, { email: Email.make("books@example.net") });
      const invoice = yield* invoiceFor(id, 4900);
      yield* send(id);
      yield* Post.send;
      const { text: plain } = yield* Post.letterTo("customer0@example.com");
      assert.notInclude(plain, "Charged right away");
      const former = linkIn(plain);
      yield* send(id, { to: { _tag: "Contact", id: contact }, invoices: [invoice.id], days: 14 });
      yield* Post.send;
      const { subject, text } = yield* Post.letterTo("books@example.net");
      assert.include(subject, "Payment method for Ada Lovelace");
      assert.include(text, "US$49.00");
      World.isWith(yield* look(linkIn(text)), { _tag: "Open" });
      World.isWith(yield* look(former), { _tag: "Over" });
      World.isWith((yield* inquiry(ofAccount(id)(MethodLinks.view))).open ?? undefined, {
        recipient: "books@example.net",
        until: "2025-01-29",
      });
    }),
  );

  test.effect("shows whoever has it what it is for, and nothing once it is over", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* invoiceFor(id, 4900);
      yield* send(id, { invoices: [invoice.id] });
      const token = yield* lastToken;
      const seen = yield* look(token);
      World.isWith(seen, { _tag: "Open", customer: "Ada Lovelace", until: "2025-01-22", isAutomatic: true });
      assert(seen._tag === "Open");
      assert.deepStrictEqual(seen.gateways, [stripe]);
      assert.lengthOf(seen.invoices, 1);
      World.isWith(seen.total, { amount: 4900 });
      World.isWith(yield* look(Redacted.make("nobody")), { _tag: "Over" });
      yield* World.setDay("2025-01-22");
      World.isWith(yield* look(token), { _tag: "Open" });
      yield* World.setDay("2025-01-23");
      World.isWith(yield* look(token), { _tag: "Over" });
      World.isWith(yield* Effect.flip(begin(token)), { _tag: "Refused", rule: "link_expired" });
    }),
  );

  test.effect("is good no more once it is withdrawn, or the account closed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* send(id);
      const first = yield* lastToken;
      yield* World.onAccount(id, MethodLinks.withdraw);
      World.isWith(yield* look(first), { _tag: "Over" });
      assert.strictEqual(yield* Desk.answerOf(World.onAccount(id, MethodLinks.withdraw)), "NotFound");
      yield* send(id);
      const second = yield* lastToken;
      yield* World.onAccount(id, Erasure.close(Erasure.wished));
      World.isWith(yield* look(second), { _tag: "Over" });
      World.isWith(yield* back(second, null), { status: 404 });
      assert.strictEqual(yield* Desk.answerOf(send(id)), "account_closed");
    }),
  );

  test.effect("keeps the method before all others, charges the invoices to it and has renewals charged, once", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id, "before");
      yield* World.onAccount(id, Charging.setAutomatic(false));
      const one = yield* invoiceFor(id, 4900);
      yield* invoiceFor(id, 700);
      yield* send(id, { invoices: [one.id] });
      const token = yield* lastToken;
      const { begun, note } = yield* begin(token);
      assert.strictEqual(begun._tag, "Redirect");
      assert.deepStrictEqual(yield* back(token, note), { status: 303, outcome: "kept" });
      const [method, ...others] = yield* methodsOf(id);
      World.isWith(method, { label: "Visa •••• 4242" });
      assert.lengthOf(others, 1);
      assert.deepStrictEqual(yield* statusesOf(id), ["paid", "unpaid"]);
      World.isWith(yield* inquiry(ofAccount(id)(Charging.view)), { isAutomatic: true });
      World.isWith(yield* look(token), { _tag: "Kept", customer: "Ada Lovelace" });
      // Whoever goes back in the browser changes nothing, and nobody can leave another one.
      yield* back(token, note);
      assert.lengthOf(yield* methodsOf(id), 2);
      World.isWith(yield* Effect.flip(begin(token)), { _tag: "Refused", rule: "link_expired" });
    }),
  );

  test.effect("stays good as long as the provider has kept nothing", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* invoiceFor(id, 4900);
      yield* send(id, { invoices: [invoice.id] });
      const token = yield* lastToken;
      const { note } = yield* begin(token);
      assert.deepStrictEqual(yield* back(token, note, ""), { status: 303, outcome: "pending" });
      World.isWith(yield* look(token), { _tag: "Open" });
      assert.deepStrictEqual(yield* statusesOf(id), ["unpaid"]);
    }),
  );

  test.effect("leaves the invoices unpaid if the charge is declined, and the method kept", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const invoice = yield* invoiceFor(id, 4900);
      yield* send(id, { invoices: [invoice.id] });
      const token = yield* lastToken;
      const { note } = yield* begin(token);
      const declining = World.stripeWith({
        charge: () => Effect.fail(new ModuleError({ reason: "Refused", detail: "Declined." })),
      });
      assert.deepStrictEqual(yield* declining(back(token, note)), { status: 303, outcome: "kept" });
      assert.isUndefined(yield* Ref.get(trouble));
      assert.lengthOf(yield* methodsOf(id), 1);
      assert.deepStrictEqual(yield* statusesOf(id), ["unpaid"]);
      const seen = yield* look(token);
      assert(seen._tag === "Kept");
      World.isWith(seen.invoices[0], { isPaid: false });
    }),
  );

  test.effect("is only for what the customer has and what is offered", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const { id: stranger } = yield* Desk.addContact(other, { email: Email.make("other@example.net") });
      const invoice = yield* invoiceFor(other, 4900);
      assert.strictEqual(yield* Desk.answerOf(send(id, { to: { _tag: "Contact", id: stranger } })), "NotFound");
      assert.strictEqual(yield* Desk.answerOf(send(id, { invoices: [invoice.id] })), "NotFound");
      assert.strictEqual(
        yield* Desk.answerOf(send(id, { gateways: [GatewayName.make("paypal")] })),
        "gateway_disabled",
      );
      assert.strictEqual(yield* World.mailsOf("MethodRequested"), 0);
    }),
  );
});
