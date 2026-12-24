import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Struct } from "effect";
import { TestClock } from "effect/testing";

import { ofInstant } from "#domain/CalendarDate";
import type { NetworkIssueId } from "#domain/Ids";
import type { NetworkIssueFilter } from "#domain/IssueRecords";
import { type IssueUpdateInput, type NetworkIssueEdit, phaseOf } from "#domain/NetworkIssues";
import type { Permission } from "#domain/Permission";
import { Email } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Failures from "#server/Failures";
import * as Following from "#server/Following";
import * as Network from "#server/Network";
import { inquiry, known, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const onlyServer = Effect.flatMap(Database, ({ read }) => known(read.query.servers.findFirst()));

const update: IssueUpdateInput = {
  status: "investigating",
  body: { en: "We look for the **cause**.", de: "Wir suchen die **Ursache**." },
  endsAt: null,
  nextAt: null,
  isMailed: true,
};

const add = (values: Partial<NetworkIssueEdit> = {}, first: Partial<IssueUpdateInput> | null = {}) =>
  Effect.gen(function* () {
    const issue: NetworkIssueEdit = {
      title: { en: "Websites are down", de: "Websites nicht erreichbar" },
      kind: "outage",
      serverId: (yield* onlyServer).id,
      parts: ["web"],
      priority: "high",
      startsAt: yield* DateTime.now,
      ...values,
    };
    return yield* operation(Network.addIssue({ ...issue, update: first === null ? null : { ...update, ...first } }));
  });

const tell = (id: NetworkIssueId, values: Partial<IssueUpdateInput>) =>
  operation(Network.tell(id, { ...update, ...values }));

const list = (filter: NetworkIssueFilter) => inquiry(Network.issueRecords(filter));
const idsOf = (filter: NetworkIssueFilter) =>
  Effect.map(list(filter), ({ entries }) => Array.map(entries, Struct.get("id")));

/** Somebody who may do nothing but this. */
const adminWith = (name: string, permissions: ReadonlyArray<Permission>) =>
  Effect.tap(Desk.addAdmin(name), () =>
    operation(
      Writer.use((writer) => writer.update(tables.roles).set({ permissions }).where(eq(tables.roles.name, name))),
    ),
  );

layer(Post.layer, { buildPerTest: true })("The mails about an issue", (test) => {
  test.effect("are counted: whom they would reach, how many went out, and what became of them", () =>
    Effect.gen(function* () {
      const { id: serverId } = yield* onlyServer;
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ada = yield* World.addCustomer("Ada", { email: Email.make("ada@example.com") });
      const bob = yield* World.addCustomer("Bob", { email: Email.make("bob@example.com"), language: "de" });
      yield* World.addCustomer("Nobody");
      yield* World.running(ada.id, productId);
      yield* World.running(ada.id, productId);
      yield* World.running(bob.id, productId);
      const email = Email.make("stranger@example.com");
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          yield* writer.insert(tables.followers).values({ email, language: "de", since: yield* DateTime.now });
        }),
      );
      yield* World.work;

      const asked = { kind: "outage", serverId } as const;
      assert.deepStrictEqual(yield* inquiry(Following.audience(asked)), {
        recipients: 3,
        languages: [
          { language: "de", recipients: 2 },
          { language: "en", recipients: 1 },
        ],
      });
      const root = yield* Desk.addAdmin("Root");
      const record = (id: NetworkIssueId) => inquiry(Network.issueRecord(id)).pipe(Desk.asAdmin(root));
      const id = yield* add();
      yield* World.work;
      assert.deepStrictEqual((yield* record(id)).mails, { ordered: 0, sent: 3, returned: 0, failed: 0 });
      yield* tell(id, { status: "identified", isMailed: false });
      // Ada does not want to hear of this one any more, and still would of others.
      yield* World.onAccount(ada.id, Following.follow(id, false));
      assert.strictEqual((yield* inquiry(Following.audience({ ...asked, issueId: id }))).recipients, 2);
      assert.strictEqual((yield* inquiry(Following.audience(asked))).recipients, 3);
      yield* Post.answer("bob@example.com", "Refused");
      yield* tell(id, { status: "resolved" });
      yield* World.work;

      const { mails, updates } = yield* record(id);
      assert.deepStrictEqual(Array.map(updates, Struct.get("mailed")), [2, 0, 3]);
      assert.deepStrictEqual(mails, { ordered: 0, sent: 4, returned: 0, failed: 1 });
      const { entries } = yield* inquiry(Network.issueRecords({}));
      assert.deepStrictEqual(Array.map(entries, Struct.get("mailed")), [3]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The issues that staff see", (test) => {
  test.effect("stand where their readers see them, and are found by that", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      const at = (hours: number) => DateTime.add(now, { hours });
      const draft = yield* add({ title: { en: "Not told" }, serverId: null }, null);
      const outage = yield* add();
      const over = yield* add({ title: { de: "Behoben" }, startsAt: at(-30) }, { status: "resolved", endsAt: at(-29) });
      const planned = yield* add(
        { title: { en: "New disks" }, kind: "maintenance", startsAt: at(48) },
        { status: "scheduled", endsAt: at(50) },
      );

      assert.deepStrictEqual(yield* inquiry(Network.issueCounts), { current: 1, planned: 1, over: 1, draft: 1 });
      assert.deepStrictEqual(yield* idsOf({ stage: "draft" }), [draft]);
      assert.deepStrictEqual(yield* idsOf({ stage: "current" }), [outage]);
      assert.deepStrictEqual(yield* idsOf({ stage: "over" }), [over]);
      assert.deepStrictEqual(yield* idsOf({ stage: "planned" }), [planned]);
      assert.deepStrictEqual(yield* idsOf({ kind: "maintenance" }), [planned]);
      assert.deepStrictEqual(yield* idsOf({ search: "behob" }), [over]);
      assert.deepStrictEqual(yield* idsOf({ serverId }), [planned, outage, over]);
      const today = ofInstant(DateTime.makeZonedUnsafe(now, { timeZone: "UTC" }));
      assert.sameMembers([...(yield* idsOf({ from: today, until: today }))], [draft, outage]);

      // Work that was planned ends by itself, for staff as for everyone else.
      yield* TestClock.adjust("49 hours");
      assert.deepStrictEqual(yield* idsOf({ stage: "current" }), [planned, outage]);
      yield* TestClock.adjust("2 hours");
      assert.deepStrictEqual(yield* idsOf({ stage: "over" }), [planned, over]);
      const later = yield* DateTime.now;
      const { entries } = yield* list({});
      assert.lengthOf(entries, 4);
      for (const { endsAt, stage, startsAt, status } of entries)
        assert.strictEqual(stage, status === null ? "draft" : phaseOf({ endsAt, startsAt, status }, later));
    }),
  );

  test.effect("tell what else happened with the server meanwhile, to those who may see that", () =>
    Effect.gen(function* () {
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      const { id: serviceId } = yield* World.running(
        customerId,
        yield* World.addProduct({ prices: { monthly: 1000 } }),
      );
      const departmentId = yield* Desk.addDepartment("Support");
      const fail = operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const id = yield* known(
            Failures.record({ _tag: "Usage", serverId }, "Web 1", { _tag: "Elsewhere", detail: "No answer." }),
          );
          // The database has a clock of its own.
          const createdAt = yield* DateTime.now;
          yield* writer.update(tables.failures).set({ createdAt }).where(eq(tables.failures.id, id));
        }),
      );
      yield* fail;
      yield* Desk.open(customerId, departmentId, serviceId);
      yield* TestClock.adjust("1 hour");
      const id = yield* add({}, { isMailed: false });
      yield* TestClock.adjust("10 minutes");
      yield* fail;
      yield* Desk.open(customerId, departmentId, serviceId);
      yield* Desk.open(customerId, departmentId);
      yield* TestClock.adjust("10 minutes");
      yield* tell(id, { status: "resolved", isMailed: false });
      yield* TestClock.adjust("10 minutes");
      yield* fail;

      const beside = (permissions: ReadonlyArray<Permission>) =>
        Effect.gen(function* () {
          const admin = yield* adminWith(Array.join(permissions, "-"), permissions);
          const found = yield* inquiry(Network.issueRecord(id)).pipe(Desk.asAdmin(admin));
          return [found.failures.length, found.tickets.length];
        });
      assert.deepStrictEqual(yield* beside(["all"]), [1, 1]);
      assert.deepStrictEqual(yield* beside(["content", "support"]), [0, 1]);
      assert.deepStrictEqual(yield* beside(["content", "logs"]), [1, 0]);
      assert.deepStrictEqual(yield* beside(["content"]), [0, 0]);
    }),
  );
});
