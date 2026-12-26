import { assert, layer } from "@effect/vitest";
import { Array, Cause, Effect, Redacted, Ref, Schema, Struct } from "effect";

import { InvoiceId, MailId } from "#domain/Ids";
import { type Job, matterOf, taskOf } from "#domain/Job";
import { FailureEntry, type TimelineFilter } from "#domain/Logs";
import * as Daily from "#server/Daily";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Failures from "#server/Failures";
import * as JobStore from "#server/JobStore";
import * as Logs from "#server/Logs";
import * as Modules from "#server/Modules";
import { refused } from "#server/modules/ModuleError";
import { auditAccount, inquiry, operation } from "#server/Operation";
import { Vault } from "#server/security/Vault";
import * as Sight from "#server/Sight";
import { troubleOf } from "#server/Trouble";

import { addAdmin, addClerk, addMember, as, asAdmin, ip } from "../support/desk.ts";
import * as World from "../support/world.ts";

const actors = (filter: TimelineFilter) =>
  Effect.map(inquiry(Logs.activities(filter)), ({ entries }) =>
    Array.map(entries, ({ actor, customer, name }) => [actor, name, customer?.name]),
  );
const asked = (filter: TimelineFilter) =>
  Effect.map(inquiry(Logs.calls(filter)), ({ entries }) => Array.map(entries, Struct.get("action")));
const noOpen = () => Effect.die("A failure view opened a sealed job.");

layer(World.layer, { buildPerTest: true })("The log", (test) => {
  test.effect("names who did what, on whose account", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const admin = yield* addAdmin("Grete");
      const contact = yield* addMember(ada.id, {});
      const owner = { _tag: "User", id: ada.ownerId, contactId: null, ip } as const;
      const did = World.onAccount(ada.id, auditAccount({ _tag: "ProfileChanged" }));
      yield* did.pipe(asAdmin(admin));
      yield* did.pipe(as(owner));
      yield* did.pipe(as({ _tag: "User", id: contact.userId, contactId: contact.id, ip }));
      yield* World.onAccount(grace.id, auditAccount({ _tag: "EmailVerified" }));

      const byAdmin = ["admin", "Grete", "Ada Lovelace"];
      const onAda = [
        ["customer", "Charles Babbage", "Ada Lovelace"],
        ["customer", "Ada Lovelace", "Ada Lovelace"],
        byAdmin,
      ];
      assert.deepStrictEqual(yield* actors({ about: ada.id }), onAda);
      assert.deepStrictEqual(yield* actors({ adminId: admin }), [byAdmin]);
      assert.deepStrictEqual(yield* actors({ actor: "admin" }), [byAdmin]);
      assert.deepStrictEqual(yield* actors({ actor: "customer", adminId: admin }), []);
      assert.deepStrictEqual(yield* actors({ about: grace.id }), [["system", null, "Grace Hopper"]]);
    }),
  );

  test.effect("has nothing for whoever may see none of its kinds", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, auditAccount({ _tag: "ProfileChanged" }));
      yield* addAdmin("Grete");
      const nobody = yield* addClerk("Noah", []);
      const told = yield* Sight.ofDeeds.pipe(asAdmin(nobody));
      assert.deepStrictEqual((yield* inquiry(Logs.activities({}, told))).entries, []);
    }),
  );

  test.effect("of other systems can be reduced to one of them and to what failed", () =>
    Effect.gen(function* () {
      yield* Effect.void.pipe(Modules.logged("stripe", "charge", "1", Modules.nothing));
      yield* Effect.exit(refused("No.").pipe(Modules.logged("stripe", "refund", "2", Modules.nothing)));
      yield* Effect.void.pipe(Modules.logged("cpanel", "create", "3", Modules.nothing));
      assert.deepStrictEqual(yield* asked({}), ["create", "refund", "charge"]);
      assert.deepStrictEqual(yield* asked({ module: "stripe" }), ["refund", "charge"]);
      assert.deepStrictEqual(yield* asked({ only: "failed" }), ["refund"]);
      assert.deepStrictEqual(yield* asked({ search: "REFUND" }), ["refund"]);
      assert.deepStrictEqual(yield* asked({ search: "no." }), ["refund"]);
      assert.deepStrictEqual(yield* asked({ search: "%" }), []);
    }),
  );

  test.effect("of failures does not persist a one-time link", () =>
    Effect.gen(function* () {
      const { waiting } = yield* World.Outside;
      const { ownerId } = yield* World.addCustomer();
      const link = Redacted.make("https://my.example/reset/one-time-secret");
      const job: Job = {
        _tag: "Mail",
        id: MailId.make("01948a3e-0000-7000-8000-000000000002"),
        recipient: { _tag: "Person", person: { _tag: "User", id: ownerId } },
        message: { _tag: "ResetPassword", link, until: World.soon, from: null },
      };
      yield* operation(Failures.record(job, "ResetPassword", { _tag: "Elsewhere", detail: "No such mailbox." }));
      const { read } = yield* Database;
      const stored = yield* read.query.failures.findFirst();
      assert(stored !== undefined);
      const serialized = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(stored);
      assert.notInclude(serialized, "one-time-secret");
      yield* operation(Failures.retry(stored.id));
      assert.deepStrictEqual(
        Array.map(yield* Ref.get(waiting), (each) => each.job),
        [job],
      );
    }),
  );

  test.effect("of failures does not persist the details of a defect", () =>
    Effect.gen(function* () {
      yield* operation(Failures.record({ _tag: "TaxRates" }, "EU", troubleOf(Cause.die("one-time-secret"))));
      const { read } = yield* Database;
      const stored = yield* read.query.failures.findFirst();
      assert(stored !== undefined);
      const serialized = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(stored);
      assert.notInclude(serialized, "one-time-secret");
    }),
  );

  test.effect("of failures does not show the secrets that a job holds", () =>
    Effect.gen(function* () {
      const { waiting } = yield* World.Outside;
      const { ownerId: id } = yield* World.addCustomer();
      const admin = yield* addAdmin("Grete");
      const { read } = yield* Database;
      const job: Job = {
        _tag: "Mail",
        id: MailId.make("01948a3e-0000-7000-8000-000000000000"),
        recipient: { _tag: "Person", person: { _tag: "User", id } },
        message: { _tag: "EmailChanged", email: "secret-link@example.com" },
      };
      const stored = yield* JobStore.seal(job);
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.failures).values({
            ...stored,
            task: taskOf(job),
            matter: matterOf(job),
            subject: job.message._tag,
            trouble: { _tag: "Elsewhere", detail: "No such mailbox." },
          }),
        ),
      );
      const { entries } = yield* inquiry(Failures.list({}));
      const [failure] = entries;
      assert(failure !== undefined);
      World.isWith(failure, { task: "mail", subject: "EmailChanged" });
      const shown = yield* Schema.encodeEffect(Schema.fromJsonString(FailureEntry))(failure);
      assert.notInclude(shown, "secret-link");

      yield* operation(Failures.retry(failure.id)).pipe(asAdmin(admin));
      assert.deepStrictEqual(
        Array.map(yield* Ref.get(waiting), (each) => each.job),
        [job],
      );
      assert.lengthOf(yield* read.query.failures.findMany(), 0);
      const { entries: log } = yield* inquiry(Logs.activities({ adminId: admin }));
      World.isWith(log[0]?.activity, { _tag: "JobRetried", task: "mail", subject: "EmailChanged" });
    }),
  );

  test.effect("of failures can be listed and dismissed without opening the job", () =>
    Effect.gen(function* () {
      const admin = yield* addAdmin("Grete");
      const trouble = { _tag: "Elsewhere", detail: "It is away." } as const;
      yield* operation(Failures.record({ _tag: "TaxRates" }, "EU", trouble));
      yield* operation(Failures.record({ _tag: "TaxRates" }, "EU", trouble));
      const { read } = yield* Database;
      const stored = yield* read.query.failures.findMany({ orderBy: { id: "asc" } });
      const [first, second] = stored;
      assert(first !== undefined && second !== undefined);
      const vault = yield* Vault;
      const withoutOpen = Vault.of({ ...vault, open: noOpen, tryOpen: noOpen });

      yield* operation(Failures.dismiss(first.id)).pipe(asAdmin(admin), Effect.provideService(Vault, withoutOpen));
      const { entries } = yield* inquiry(Failures.list({})).pipe(Effect.provideService(Vault, withoutOpen));
      assert.lengthOf(entries, 1);
      World.isWith(entries[0], { id: second.id, task: "taxRates", matter: null });
    }),
  );

  test.effect("of failures leads to what each is about, and has all of them done again at once", () =>
    Effect.gen(function* () {
      const { waiting } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const invoiceId = InvoiceId.make("01948a3e-0000-7000-8000-000000000001");
      const jobs: ReadonlyArray<Job> = [
        { _tag: "Charge", invoiceId, declined: [] },
        { _tag: "TaxId", customerId: id, number: "DE1" },
        { _tag: "TaxRates" },
      ];
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          yield* Effect.forEach(jobs, (job) =>
            Effect.flatMap(JobStore.seal(job), (stored) =>
              writer.insert(tables.failures).values({
                ...stored,
                task: taskOf(job),
                matter: matterOf(job),
                subject: "",
                trouble: { _tag: "Elsewhere", detail: "It is away." },
              }),
            ),
          );
        }),
      );
      const { entries } = yield* inquiry(Failures.list({}));
      assert.deepStrictEqual(Array.map(entries, Struct.get("matter")), [
        null,
        { _tag: "Customer", id },
        { _tag: "Invoice", id: invoiceId },
      ]);

      yield* operation(Failures.retryAll({})).pipe(asAdmin(yield* addAdmin("Grete")));
      assert.deepStrictEqual(
        Array.map(yield* Ref.get(waiting), (each) => each.job),
        jobs,
      );
      assert.isEmpty((yield* inquiry(Failures.list({}))).entries);
    }),
  );

  test.effect("says who had the daily work done", () =>
    Effect.gen(function* () {
      const admin = yield* addAdmin("Grete");
      yield* operation(Daily.order({ tasks: ["remind"] })).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* World.waiting, ["daily"]);
      const { entries } = yield* inquiry(Logs.activities({ adminId: admin }));
      World.isWith(entries[0]?.activity, { _tag: "DailyWorkOrdered", tasks: ["remind"] });
    }),
  );
});
