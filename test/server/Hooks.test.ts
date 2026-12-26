import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, Redacted, Ref, Schema, String } from "effect";
import { Mac } from "effect/crypto";
import { Base64 } from "effect/encoding";

import { Destination, Event, type EventName, type HookInput, unconditional } from "#domain/Hooks";
import type { HookId } from "#domain/Ids";
import { OwnAmount } from "#domain/OwnAmount";
import { CurrencyCode, Email } from "#domain/Text";
import * as Connections from "#server/Connections";
import * as Currencies from "#server/Currencies";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Hooks from "#server/hooks/Hooks";
import * as Preview from "#server/hooks/Preview";
import * as Ledger from "#server/Ledger";
import { audit, inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";
import * as TicketStatuses from "#server/TicketStatuses";
import * as Upgrades from "#server/Upgrades";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const program = Destination.make({ _tag: "Program", url: "https://program.example/events" });

const input = (values: Partial<HookInput> = {}): HookInput => ({
  name: "Accounting",
  enabled: true,
  events: ["InvoicePaid", "PaymentReceived"],
  conditions: unconditional,
  withContact: false,
  language: "en",
  ...values,
});

const addHook = (values: Partial<HookInput> = {}, destination: Destination = program) =>
  operation(Hooks.add({ ...input(values), destination }));

const told = World.Outside.use(({ told: all }) => Ref.get(all));
const read = Schema.decodeEffect(Schema.fromJsonString(Schema.toCodecJson(Event)));
const events = Effect.flatMap(told, (all) => Effect.forEach(all, ({ body }) => read(body)));
const tags = Effect.map(events, (all) => Array.map(all, ({ activity }) => activity._tag));

const preview = (event: EventName) => inquiry(Preview.of(event, "de"));
const deliveries = (id: HookId) => Effect.map(inquiry(Hooks.deliveryList(id, {})), ({ entries }) => entries);
const failures = Database.use(({ read: find }) => find.query.failures.findMany());

/** A customer with an invoice of twelve dollars. */
const billed = (values: Parameters<typeof World.addCustomer>[1] = {}) =>
  Effect.gen(function* () {
    const customer = yield* World.addCustomer("Grace Hopper", values);
    const plan = yield* World.addProduct({ prices: { monthly: 1200 } });
    const { invoice } = yield* World.order(customer.id, { products: [World.cartProduct(plan)] });
    return { customer, invoice, plan };
  });

const signature = Effect.fnUntraced(function* (secret: Redacted.Redacted, content: string) {
  const mac = yield* Mac.Mac;
  const bytes = yield* Effect.fromResult(Base64.decode(String.replace("whsec_", "")(Redacted.value(secret))));
  const key = yield* Mac.key(Mac.hmacSha256, bytes);
  return `v1,${Base64.encode(yield* mac.sign(key, new TextEncoder().encode(content)))}`;
});

layer(World.layer, { buildPerTest: true })("Hooks", (test) => {
  test.effect("tell of what they wait for, as it is once everything is done", () =>
    Effect.gen(function* () {
      yield* addHook();
      const { customer, invoice } = yield* billed();
      yield* World.pay(invoice, "payment-1");
      assert.lengthOf(yield* told, 0);
      yield* World.work;

      const all = yield* events;
      assert.sameMembers(yield* tags, ["PaymentReceived", "InvoicePaid"]);
      const [event] = all;
      assert(event !== undefined);
      World.isWith(event, {
        version: 1,
        customer: { id: customer.id, name: "Grace Hopper", company: "", group: null },
      });
      // The payment is told of first, and by then the invoice is paid.
      World.isWith(event.invoice, { id: invoice.id, status: "paid", balance: World.dollars(0) });
      World.isWith(event.activity, { amount: World.dollars(1200), reference: "payment-1" });
      assert.strictEqual(event.link, `https://my.example/admin/invoices/${invoice.id}`);
    }),
  );

  test.effect("tell nothing of what did not happen in the end", () =>
    Effect.gen(function* () {
      const { id } = yield* addHook({ events: ["AccountCreated"] });
      const failing = operation(
        Effect.gen(function* () {
          yield* audit({ _tag: "AccountCreated" });
          return yield* Ledger.refuse("in_use");
        }),
      );
      assert.strictEqual(yield* Desk.answerOf(failing), "in_use");
      assert.deepStrictEqual(yield* World.waiting, []);
      assert.lengthOf(yield* deliveries(id), 0);
    }),
  );

  test.effect("stay silent while they are off, and for what they do not wait for", () =>
    Effect.gen(function* () {
      yield* addHook({ enabled: false });
      yield* addHook({ name: "Others", events: ["OrderCancelled"] });
      const { invoice } = yield* billed();
      yield* World.pay(invoice, "payment-1");
      yield* World.work;
      assert.lengthOf(yield* told, 0);
    }),
  );

  test.effect("say how to reach a customer only if they are to", () =>
    Effect.gen(function* () {
      yield* addHook({ events: ["OrderPlaced"] });
      yield* addHook({ name: "Newsletter", events: ["OrderPlaced"], withContact: true });
      const { customer } = yield* billed({ marketing: "all" });
      yield* World.work;
      const contacts = Array.map(yield* events, (event) => event.customer?.contact);
      assert.sameDeepMembers(contacts, [
        undefined,
        { email: customer.email, language: "en", country: null, marketing: "all" },
      ]);
    }),
  );

  test.effect("name statuses of tickets as the operator does, and follow what takes the place of another", () =>
    Effect.gen(function* () {
      const admin = yield* Desk.addAdmin("Ada");
      const desk = yield* Desk.addDepartment("Help");
      const sales = yield* Desk.addDepartment("Sales");
      const maker = yield* Desk.addStatus("With the maker", "held");
      const asked = yield* Desk.addStatus("We have asked", "resting");
      const { id } = yield* addHook({
        events: ["TicketOpened", "TicketReplied"],
        conditions: { ...unconditional, departments: [desk], ticketStatuses: [maker] },
      });
      const customer = yield* World.addCustomer();
      const ticket = yield* Desk.open(customer.id, desk);
      yield* Desk.answer(admin, ticket.id, { status: maker });
      yield* World.work;
      const [event, ...others] = yield* events;
      assert.isEmpty(others);
      World.isWith(event?.ticket, { status: maker, statusName: "With the maker", meaning: "held" });

      World.isWith(yield* inquiry(TicketStatuses.uses(maker)), { hooks: 1, rules: 0 });
      yield* operation(TicketStatuses.remove(maker, { successor: asked }));
      yield* operation(Support.removeDepartment(desk, { successor: sales }));
      World.isWith((yield* inquiry(Hooks.view(id))).conditions, { departments: [sales], ticketStatuses: [asked] });
    }),
  );

  test.effect("sign with the present secret, and with the former one until it ends", () =>
    Effect.gen(function* () {
      const { id, secret } = yield* addHook();
      assert(secret !== null);
      const signedWith = Effect.gen(function* () {
        yield* operation(Hooks.test(id));
        yield* World.work;
        const last = Array.last(yield* told);
        assert(last._tag === "Some");
        const { body, headers } = last.value;
        const { "webhook-id": name, "webhook-signature": signatures, "webhook-timestamp": at } = headers;
        assert.strictEqual(at, "1736942400");
        World.isWith(yield* read(body), { id: name });
        return { content: `${name}.${at}.${body}`, signatures };
      });

      const before = yield* signedWith;
      assert.strictEqual(before.signatures, yield* signature(secret, before.content));

      const { secret: next } = yield* operation(Hooks.replaceSecret(id, { days: 7 }));
      const between = yield* signedWith;
      assert.strictEqual(
        between.signatures,
        `${yield* signature(next, between.content)} ${yield* signature(secret, between.content)}`,
      );

      const former = Array.last((yield* inquiry(Hooks.view(id))).secrets);
      assert(former._tag === "Some");
      yield* operation(Hooks.endSecret(id, former.value.id));
      const after = yield* signedWith;
      assert.strictEqual(after.signatures, yield* signature(next, after.content));
    }),
  );

  test.effect("say once that nothing arrives, and send again what was given up", () =>
    Effect.gen(function* () {
      const { id } = yield* addHook({ events: ["AccountCreated"] });
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, World.unreachable);
      yield* operation(audit({ _tag: "AccountCreated" }));
      yield* operation(audit({ _tag: "AccountCreated" }));
      const [second, first] = yield* deliveries(id);
      assert(first !== undefined && second !== undefined);

      const bring = (deliveryId: typeof first.id, attempt: number) =>
        Effect.exit(World.handle({ _tag: "Tell", deliveryId }, attempt));
      assert.isTrue(Exit.isFailure(yield* bring(first.id, 1)));
      // The staff are not told yet, and whoever looks sees it.
      assert.isNull((yield* inquiry(Hooks.view(id))).failingSince);
      World.isWith((yield* inquiry(Connections.hook(id))).standing, { state: "failing", trouble: "HTTP 503" });
      yield* bring(first.id, 8);
      yield* bring(second.id, 8);
      const given = yield* inquiry(Hooks.deliveryView(first.id));
      assert.strictEqual(given.status, "failed");
      assert.deepStrictEqual(
        Array.map(given.attempts, ({ answer, status }) => [status, answer]),
        [
          [503, "Under repair."],
          [503, "Under repair."],
        ],
      );
      // The staff hear of the hook and not of each event.
      assert.deepStrictEqual(
        Array.map(yield* failures, ({ subject }) => subject),
        ["Accounting"],
      );
      assert.strictEqual(yield* World.mailsOf("StaffFailure"), 0);
      const { hook, standing, undelivered } = yield* inquiry(Connections.hook(id));
      assert.isNotNull(hook.failingSince);
      assert.deepStrictEqual(undelivered, { waiting: 0, failed: 2, nextAt: null });
      World.isWith(standing, { state: "failing", trouble: "HTTP 503", succeededAt: null });
      // What is still tried is sent with it, and in the order in which it happened.
      yield* operation(audit({ _tag: "AccountCreated" }));
      World.isWith(yield* inquiry(Hooks.undelivered(id)), { waiting: 1, failed: 2 });
      const [third] = yield* deliveries(id);
      World.isWith(third, { status: "waiting", attempts: 0 });

      yield* Ref.set(trouble, undefined);
      const before = (yield* told).length;
      yield* operation(Hooks.sendUndelivered(id));
      yield* World.work;
      assert.lengthOf(yield* told, before + 3);
      assert.deepStrictEqual(
        Array.map(yield* deliveries(id), ({ status }) => status),
        ["delivered", "delivered", "delivered"],
      );
      assert.lengthOf((yield* inquiry(Hooks.deliveryList(id, { status: "undelivered" }))).entries, 0);
      assert.isNull((yield* inquiry(Hooks.view(id))).failingSince);

      // A job that is done twice sends nothing twice.
      const count = (yield* told).length;
      yield* bring(first.id, 1);
      assert.lengthOf(yield* told, count);
      yield* operation(Hooks.sendAgain(first.id));
      yield* World.work;
      assert.lengthOf(yield* told, count + 1);
    }),
  );

  test.effect("write to mail addresses in their language", () =>
    Effect.gen(function* () {
      const to = Array.map(["books@example.com", "boss@example.com"], (address) => Email.make(address));
      const { id, secret } = yield* addHook({ language: "de" }, { _tag: "Mail", to });
      assert.isNull(secret);
      yield* operation(Hooks.test(id));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffEvent"), 1);
      const [delivery] = yield* deliveries(id);
      World.isWith(delivery, { status: "delivered" });
    }),
  );

  test.effect("show beforehand what they will say, by the last time that it happened", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Root");
      assert.isNull(yield* preview("AccountCreated"));
      const { id } = yield* World.addCustomer();
      yield* operation(audit({ _tag: "AccountCreated" }, id));
      const shown = yield* preview("AccountCreated");
      assert(shown !== null);
      assert.strictEqual(shown.link, "In wsctl öffnen");
      assert.include(shown.title, "Konto");
      assert.deepStrictEqual(shown.facts[0]?.value, "Ada Lovelace");

      const limited = yield* Desk.addColleague("Limited", ["settings"]);
      assert.strictEqual(
        yield* Desk.answerOf(preview("OrderPlaced").pipe(Desk.asAdmin(limited))),
        "permission_not_yours",
      );
    }),
  );

  test.effect("show beforehand no mail to whoever may not read it", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Root");
      const { id } = yield* World.addCustomer();
      const sent = (purpose: "Customer" | "Invoice", subject: string) =>
        operation(audit({ _tag: "MessageSent", subject, purpose, customers: 1 }, id));
      yield* sent("Customer", "Your contract");
      yield* sent("Invoice", "Invoice INV-7 is overdue");
      const support = yield* Desk.addColleague("Sam", ["settings", "customers"]);
      const shown = yield* preview("MessageSent").pipe(Desk.asAdmin(support));
      assert(shown !== null);
      assert.include(shown.title, "Your contract");
    }),
  );

  test.effect("are copied without telling anything themselves", () =>
    Effect.gen(function* () {
      const { id } = yield* addHook();
      const copy = yield* operation(Hooks.copy(id));
      const another = yield* operation(Hooks.copy(id));
      World.isWith(yield* inquiry(Hooks.view(copy)), {
        name: "Accounting 2",
        enabled: false,
        place: { channel: "Program", name: "https://program.example/events" },
      });
      World.isWith(yield* inquiry(Hooks.view(another)), { name: "Accounting 3" });
      assert.strictEqual(yield* Desk.answerOf(operation(Hooks.edit(copy, input()))), "hooks_name_taken");
    }),
  );

  test.effect("need an encrypted way unless whoever runs wsctl opened the own network", () =>
    Effect.gen(function* () {
      const inside = addHook({}, { _tag: "Program", url: "http://10.0.0.1/" });
      assert.strictEqual(yield* Desk.answerOf(inside), "hook_not_encrypted");
    }),
  );

  test.effect("are only for those who may see all that they tell", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Root");
      const limited = yield* Desk.addAdmin("Limited");
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.roles)
            .set({ permissions: ["settings", "support"] })
            .where(eq(tables.roles.name, "Limited")),
        ),
      );
      const as = Desk.asAdmin(limited);
      assert.strictEqual(yield* Desk.answerOf(addHook().pipe(as)), "permission_not_yours");
      const reaching = addHook({ events: ["TicketOpened"], withContact: true });
      assert.strictEqual(yield* Desk.answerOf(reaching.pipe(as)), "permission_not_yours");
      const { id } = yield* addHook({ events: ["TicketOpened"] }).pipe(as);
      const payments = input({ events: ["TicketOpened", "PaymentReceived"] });
      assert.strictEqual(yield* Desk.answerOf(operation(Hooks.edit(id, payments)).pipe(as)), "permission_not_yours");

      yield* operation(Hooks.edit(id, payments));
      const elsewhere = Destination.make({ _tag: "Program", url: "https://elsewhere.example/" });
      const refusals = yield* Effect.all([
        Desk.answerOf(operation(Hooks.redirect(id, elsewhere)).pipe(as)),
        Desk.answerOf(operation(Hooks.edit(id, input({ events: ["TicketOpened"] }))).pipe(as)),
        Desk.answerOf(operation(Hooks.replaceSecret(id, { days: 0 })).pipe(as)),
        Desk.answerOf(operation(Hooks.copy(id)).pipe(as)),
        Desk.answerOf(operation(Hooks.remove(id)).pipe(as)),
        Desk.answerOf(operation(Hooks.test(id)).pipe(as)),
        Desk.answerOf(operation(Hooks.sendUndelivered(id)).pipe(as)),
        Desk.answerOf(inquiry(Hooks.deliveryList(id, {})).pipe(as)),
      ]);
      assert.deepStrictEqual(Array.dedupe(refusals), ["permission_not_yours"]);
    }),
  );

  test.effect("keep nothing of what they do not tell any more, as others may handle them then", () =>
    Effect.gen(function* () {
      const reaching = { events: ["InvoicePaid", "PaymentReceived"], withContact: true } as const;
      const { id } = yield* addHook(reaching);
      const { invoice } = yield* billed();
      yield* World.pay(invoice, "payment-1");
      yield* World.work;
      yield* operation(Hooks.test(id));
      const kept = Effect.map(
        deliveries(id),
        Array.map(({ event }) => event._tag),
      );
      yield* operation(Hooks.edit(id, input(reaching)));
      assert.sameMembers(yield* kept, ["InvoicePaid", "PaymentReceived", "HookTested"]);
      yield* operation(Hooks.edit(id, input({ ...reaching, events: ["InvoicePaid"] })));
      assert.sameMembers(yield* kept, ["InvoicePaid", "HookTested"]);
      yield* operation(Hooks.edit(id, input({ events: ["InvoicePaid"] })));
      assert.deepStrictEqual(yield* kept, ["HookTested"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The conditions of a hook", (test) => {
  test.effect("mean the same amount after another currency has become the default", () =>
    Effect.gen(function* () {
      const { id } = yield* addHook({
        events: ["PaymentReceived"],
        conditions: { ...unconditional, atLeast: OwnAmount.make(1200) },
      });
      yield* operation(Currencies.makeStandard(CurrencyCode.make("JPY")));
      const { read: database } = yield* Database;
      const kept = yield* known(database.query.hooks.findFirst({ where: { id } }));
      assert.deepStrictEqual(kept.conditions, { ...unconditional, atLeast: OwnAmount.make(1800) });
    }),
  );

  test.effect("choose payments by their amount in the currency of the operator", () =>
    Effect.gen(function* () {
      yield* addHook({
        events: ["PaymentReceived"],
        conditions: { ...unconditional, atLeast: OwnAmount.make(1200) },
      });
      const { invoice } = yield* billed();
      yield* World.pay(invoice, "small", 200);
      yield* World.work;
      assert.lengthOf(yield* told, 0);
      yield* World.pay(invoice, "rest", 1000);
      yield* World.work;
      assert.lengthOf(yield* told, 0);
      const { invoice: next } = yield* billed();
      yield* World.pay(next, "whole");
      yield* World.work;
      assert.lengthOf(yield* told, 1);
    }),
  );

  test.effect("choose by group and product, and keep both from being deleted", () =>
    Effect.gen(function* () {
      const group = yield* World.addGroup("Partners", {});
      const { customer, plan } = yield* billed({ groupId: group.id });
      yield* World.work;
      const { id } = yield* addHook({
        events: ["OrderPlaced"],
        conditions: { ...unconditional, groups: [group.id], products: [plan] },
      });
      const other = yield* World.addProduct({ prices: { monthly: 500 } });
      const stranger = yield* World.addCustomer();
      yield* World.order(stranger.id, { products: [World.cartProduct(plan)] });
      yield* World.order(customer.id, { products: [World.cartProduct(other)] });
      yield* World.work;
      assert.lengthOf(yield* told, 0);
      yield* World.order(customer.id, { products: [World.cartProduct(plan)] });
      yield* World.work;
      assert.lengthOf(yield* told, 1);
      // Whoever changes to a product orders it as well.
      const { id: service } = yield* World.running(customer.id, other);
      yield* World.makeExchangeable(other, plan);
      const change = { productId: plan, cycle: "monthly", quantity: 1, choices: [] } as const;
      yield* World.onAccount(customer.id, Upgrades.order(service, change));
      yield* World.work;
      assert.lengthOf(yield* told, 2);

      const removal = operation(Writer.use((writer) => writer.delete(tables.customerGroups)));
      assert.strictEqual(yield* Desk.answerOf(removal), "in_use");
      yield* operation(Hooks.remove(id));
      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ groupId: null })));
      yield* operation(Writer.use((writer) => writer.delete(tables.customerGroups)));
      assert.strictEqual(
        yield* Desk.answerOf(addHook({ conditions: { ...unconditional, groups: [group.id] } })),
        "reference_missing",
      );
    }),
  );

  test.effect("judge only events that have what they are about", () =>
    Effect.gen(function* () {
      const sales = yield* Desk.addDepartment("Sales");
      const help = yield* Desk.addDepartment("Help");
      yield* addHook({
        events: ["TicketOpened", "AccountCreated"],
        conditions: { ...unconditional, departments: [sales], priorities: ["high"] },
      });
      const customer = yield* World.addCustomer();
      const open = (departmentId: typeof sales, priority: "high" | "low") =>
        World.onAccount(
          customer.id,
          Support.open(
            { departmentId, subject: "Hello", priority, message: "How much is it?", serviceId: null, answers: {} },
            [],
          ),
        );
      yield* open(sales, "low");
      yield* open(help, "high");
      yield* open(sales, "high");
      yield* operation(audit({ _tag: "AccountCreated" }));
      yield* World.work;
      assert.deepStrictEqual(yield* tags, ["TicketOpened", "AccountCreated"]);
      const [event] = yield* events;
      World.isWith(event?.ticket, { subject: "Hello", priority: "high" });
      assert.isFalse(Array.some(yield* told, ({ body }) => String.includes("How much is it?")(body)));
    }),
  );
});
