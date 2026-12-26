import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Ref, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { type CustomerId, type ServiceId, TransactionId } from "#domain/Ids";
import { type HistoryFilter, TimelineEntry, type TimelineFilter } from "#domain/Logs";
import { RecordId, type RelatedKind } from "#domain/Matter";
import { Network } from "#domain/Network";
import { Email } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Failures from "#server/Failures";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import * as Logs from "#server/Logs";
import * as Modules from "#server/Modules";
import { refused } from "#server/modules/ModuleError";
import { auditAccount, inquiry, known, operation } from "#server/Operation";
import * as Timeline from "#server/Timeline";
import * as Transactions from "#server/Transactions";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";
import { logMail } from "../support/zenobia.ts";

/** What an entry of any log says, in one word. */
const wordOf = TimelineEntry.match({
  Activity: ({ activity }): string => activity._tag,
  Call: ({ action }): string => action,
  Mail: ({ message }): string => message,
  Incoming: ({ subject }): string => subject,
  Failure: ({ task }): string => task,
  Mistake: ({ path }): string => path,
});
const words = ({ entries }: { readonly entries: ReadonlyArray<TimelineEntry> }) => Array.map(entries, wordOf);

const timeline = (filter: TimelineFilter) => Effect.map(inquiry(Timeline.list(filter)), words);
const history = (kind: RelatedKind, id: string, filter: HistoryFilter = {}) =>
  Effect.map(inquiry(Timeline.of(kind, id, filter)), words);
const activities = (filter: TimelineFilter) =>
  Effect.map(inquiry(Logs.activities(filter)), ({ entries }) => Array.map(entries, ({ activity }) => activity._tag));

const away = { _tag: "Elsewhere", detail: "It is away." } as const;

/** A service that was created, in whose panel something went wrong, and another one without that. */
const troubled = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
  const service = yield* World.running(customerId, productId);
  const other = yield* World.running(customerId, productId);
  const about = { customerId, matters: [{ _tag: "Service", id: service.id }] } as const;
  yield* Effect.exit(refused("No room.").pipe(Modules.logged("cpanel", "change password", "ada", about)));
  yield* operation(Failures.record({ _tag: "Provision", serviceId: service.id, work: "suspendOverdue" }, "ada", away));
  return { customerId, service, other };
});

/** Notes that a panel was asked something about a service. */
const asking = (action: string, { customerId, id }: { readonly customerId: CustomerId; readonly id: ServiceId }) =>
  Modules.logged("cpanel", action, "ada", { customerId, matters: [{ _tag: "Service", id }] });

layer(World.layer, { buildPerTest: true })("What happened", (test) => {
  test.effect("to an invoice has happened to the services on it, for those who may know of invoices", () =>
    Effect.gen(function* () {
      const { other, service } = yield* troubled;
      const { read } = yield* Database;
      const invoice = yield* known(
        read.query.invoices.findFirst({ where: { items: { serviceId: service.id } }, columns: { id: true } }),
      );
      yield* World.onAccount(
        service.customerId,
        Effect.flatMap(Ledger.invoiceOf(invoice.id), (found) =>
          auditAccount({ _tag: "InvoiceDeferred", ...Ledger.reference(found), due: CalendarDate.make("2025-03-01") }),
        ),
      );
      const [latest] = yield* timeline({ about: service.id });
      assert.strictEqual(latest, "InvoiceDeferred");
      assert.notInclude(yield* timeline({ about: other.id }), "InvoiceDeferred");
      yield* Desk.addAdmin("Grete");
      const seller = yield* Desk.addClerk("Seller", ["services"]);
      assert.notInclude(yield* history("Service", service.id).pipe(Desk.asAdmin(seller)), "InvoiceDeferred");
    }),
  );

  test.effect("to a payment is all that was done with it, and the mail that told of it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const paid = Effect.fnUntraced(function* (reference: string) {
        const lines = [
          { kind: "manual", description: "Work", amount: Amount.Amount.make(1000), taxable: false },
        ] as const;
        const { id: invoiceId } = yield* World.onAccount(id, Invoices.raise({ lines, due: World.begin }));
        yield* World.pay(yield* World.invoiceNow(invoiceId), reference);
        yield* World.work;
      });
      yield* paid("T-1");
      yield* paid("T-2");
      const [, first] = (yield* inquiry(Transactions.list({ customerId: id }))).entries;
      assert(first !== undefined);
      const { gateway, paidOn, reference } = first;
      const { mails } = yield* World.Outside;
      const told = Array.filter(yield* Ref.get(mails), ({ _tag }) => _tag === "InvoicePaid");
      assert.lengthOf(told, 2);
      yield* Effect.forEach(told, (message) => logMail(id, Email.make("ada@example.com"), message));
      const grete = Desk.asAdmin(yield* Desk.addAdmin("Grete"));
      const noted = { paidOn, gateway, reference, fee: Amount.zero, note: "Paid at the desk" };
      yield* World.onAccount(id, Transactions.edit(first.id, noted)).pipe(grete);
      assert.sameMembers(yield* history("Payment", first.id).pipe(grete), [
        "TransactionEdited",
        "InvoicePaid",
        "PaymentReceived",
      ]);
    }),
  );

  test.effect("to a record is found in every log by its ID", () =>
    Effect.gen(function* () {
      const { customerId, other, service } = yield* troubled;
      const own = yield* timeline({ about: service.id });
      assert.deepStrictEqual(Array.take(own, 2), ["suspendOverdue", "change password"]);
      assert.include(own, "ServiceActed");
      const others = yield* timeline({ about: other.id });
      assert.include(others, "ServiceActed");
      assert.notInclude(others, "change password");
      assert.notInclude(others, "suspendOverdue");
      // What is about a customer is all that happened on their account.
      const all = yield* timeline({ about: customerId });
      assert.include(all, "change password");
      assert.include(all, "suspendOverdue");
      assert.include(all, "OrderPlaced");
      assert.deepStrictEqual(yield* timeline({ about: service.id, kind: "Call", search: "room" }), ["change password"]);
    }),
  );

  test.effect("is read in parts, whichever log an entry is from", () =>
    Effect.gen(function* () {
      const { service } = yield* troubled;
      const whole = yield* inquiry(Timeline.list({ about: service.id }));
      const [first, second] = whole.entries;
      assert(first !== undefined && second !== undefined);
      assert.isTrue(whole.isLast);
      const rest = yield* inquiry(Timeline.list({ about: service.id, before: second.id }));
      assert.deepStrictEqual(rest.entries, Array.drop(whole.entries, 2));
    }),
  );

  test.effect("to a record is told as far as whoever asks may know it", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* troubled;
      const all = yield* Desk.addAdmin("Grete");
      const clerk = yield* Desk.addClerk("Clara", ["services", "customers"]);
      const writer = yield* Desk.addClerk("Wilma", ["support"]);
      const asked = history("Service", service.id);
      assert.deepStrictEqual(Array.take(yield* asked.pipe(Desk.asAdmin(all)), 2), [
        "suspendOverdue",
        "change password",
      ]);
      // What was asked of a panel is no deed by itself, and what went wrong is worth a look.
      const deeds = yield* history("Service", service.id, { only: "deeds" }).pipe(Desk.asAdmin(all));
      assert.include(deeds, "suspendOverdue");
      assert.include(deeds, "ServiceActed");
      assert.notInclude(deeds, "change password");
      const seen = yield* asked.pipe(Desk.asAdmin(clerk));
      assert.include(seen, "ServiceActed");
      assert.notInclude(seen, "change password");
      assert.notInclude(seen, "suspendOverdue");
      World.isWith(yield* Effect.flip(asked.pipe(Desk.asAdmin(writer))), { _tag: "NotFound" });
      // Whoever sees customers and not what they pay learns nothing of that either.
      yield* World.onAccount(customerId, auditAccount({ _tag: "ProfileChanged" }));
      yield* World.onAccount(
        customerId,
        auditAccount({ _tag: "InvoicesGathered", invoices: "1, 2", amount: World.dollars(2) }),
      );
      const ofCustomer = yield* history("Customer", customerId).pipe(Desk.asAdmin(clerk));
      assert.include(ofCustomer, "ProfileChanged");
      assert.notInclude(ofCustomer, "InvoicesGathered");
      World.isWith(
        yield* Effect.flip(
          history("Payment", TransactionId.make("0194a5b0-0000-7000-8000-000000000001")).pipe(Desk.asAdmin(all)),
        ),
        { _tag: "NotFound" },
      );
    }),
  );

  test.effect("at another system is told with how the same went before and after it", () =>
    Effect.gen(function* () {
      const { customerId, other, service } = yield* troubled;
      const here = { customerId, id: service.id };
      yield* Effect.succeed("Done.").pipe(asking("change password", { customerId, id: other.id }));
      yield* Effect.succeed("Done.").pipe(asking("suspend", here));
      yield* Effect.exit(refused("Still no room.").pipe(asking("change password", here)));
      yield* Effect.succeed("Done.").pipe(asking("change password", here));

      const { entries } = yield* inquiry(Logs.calls({ about: service.id }));
      const first = yield* Effect.fromOption(Array.findLast(entries, ({ action }) => action === "change password"));
      const { entry } = yield* inquiry(Timeline.view(RecordId.make(first.id)));
      if (entry._tag !== "Call") return assert.fail("It is no call.");
      assert.deepStrictEqual(Array.map(entry.attempts, Struct.get("failed")), [false, true, true]);
      assert.strictEqual(entry.attempts.at(-1)?.id, entry.id);
      return undefined;
    }),
  );

  test.effect("is found in the log by words, by days, by its part and by the network it came from", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const admin = yield* Desk.addAdmin("Grete");
      const amount = World.dollars(2);
      yield* World.onAccount(id, auditAccount({ _tag: "InvoicesGathered", invoices: "RE-7, RE-8", amount })).pipe(
        Desk.asAdmin(admin),
      );
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.activities)
            .set({ createdAt: DateTime.makeUnsafe("2025-03-01T12:00:00Z") })
            .where(eq(tables.activities.actorId, admin)),
        ),
      );
      yield* World.onAccount(id, auditAccount({ _tag: "ProfileChanged" })).pipe(Desk.asAdmin(admin));

      const [gathered, changed] = [["InvoicesGathered"], ["ProfileChanged"]];
      assert.deepStrictEqual(yield* activities({ search: "re-7" }), gathered);
      assert.deepStrictEqual(yield* activities({ search: "re-7 re-9" }), []);
      // What the parts of an entry are called is no word of it.
      assert.deepStrictEqual(yield* activities({ search: "currency" }), []);
      assert.deepStrictEqual(yield* activities({ adminId: admin, from: CalendarDate.make("2025-03-02") }), changed);
      const first = CalendarDate.make("2025-03-01");
      assert.deepStrictEqual(yield* activities({ from: first, until: first }), gathered);
      assert.deepStrictEqual(yield* activities({ about: id, area: "billing" }), gathered);
      assert.deepStrictEqual(yield* activities({ event: "ProfileChanged" }), changed);
      const from = (text: string) =>
        Effect.flatMap(Schema.decodeEffect(Network)(text), (network) => activities({ network }));
      assert.deepStrictEqual(yield* from("192.0.2.0/24"), [...changed, ...gathered]);
      assert.deepStrictEqual(yield* from("198.51.100.7"), []);
    }),
  );
});
