import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, MutableHashMap, MutableRef, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import { type NetworkIssueInput, NetworkIssueView, type ServiceIssue } from "#domain/Content";
import type { CustomerId, ServerId } from "#domain/Ids";
import type { ServerEdit, Vitals } from "#domain/Servers";
import { slotsShown } from "#domain/Systems";
import { Database, Writer } from "#server/database/Database";
import { serverSoundings, services } from "#server/database/schema/index";
import * as Feeds from "#server/Feeds";
import * as Health from "#server/Health";
import * as Logs from "#server/Logs";
import { unreachable } from "#server/modules/ModuleError";
import { Probe } from "#server/modules/Probe";
import * as Network from "#server/Network";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import type { Reader } from "#server/Readers";
import * as Servers from "#server/Servers";
import * as Systems from "#server/Systems";
import * as Watching from "#server/Watching";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const reader = (id: CustomerId | null = null): Reader => ({
  language: "en",
  customer: id === null ? null : { id, seesServices: true },
});

const onlyServer = Effect.flatMap(Database, ({ read }) => known(read.query.servers.findFirst()));

const issueOn = (serverId: ServerId | null, values: Partial<NetworkIssueInput> = {}) =>
  Effect.map(DateTime.now, (now): NetworkIssueInput => ({
    title: { en: "Outage" },
    body: { en: "We work on it." },
    kind: "outage",
    serverId,
    priority: "high",
    status: "investigating",
    startsAt: now,
    endsAt: null,
    ...values,
  }));
const tell = (serverId: ServerId | null, values?: Partial<NetworkIssueInput>) =>
  Effect.flatMap(issueOn(serverId, values), (issue) => operation(Network.addIssue(issue)));

const change = (id: ServerId, values: Partial<ServerEdit>) =>
  Effect.gen(function* () {
    const view = yield* inquiry(Servers.view(id));
    const edit = Struct.omit(view, ["id", "accounts", "suspended", "pending", "module", "answers", "vitals"]);
    yield* operation(Servers.edit(id, { ...edit, ...values }));
  });

/** Servers that answer as a test wants it. */
const outside = Effect.sync(() => {
  const silent = MutableHashMap.empty<number, true>();
  const vitals = MutableRef.make<Vitals | null>(null);
  return {
    silent,
    vitals,
    look: Watching.run.pipe(
      Effect.provideService(Probe, {
        isAnswering: (_host, port) => Effect.sync(() => !MutableHashMap.has(silent, port)),
        knock: () => Effect.never,
        vitals: () =>
          Effect.suspend(() => {
            const told = MutableRef.get(vitals);
            return told === null ? unreachable("There was no answer.") : Effect.succeed(told);
          }),
      }),
    ),
  };
});

const answerOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, { onFailure: ({ _tag }): string => _tag, onSuccess: () => "done" });

/** What a reader gets of all that there is to see. */
const given = (who: Reader) =>
  Effect.all([
    answerOf(inquiry(Network.issueList(who))),
    answerOf(inquiry(Network.serverList(who))),
    answerOf(inquiry(Feeds.network(who))),
  ]);

const answersOf = (id: ServerId) =>
  Effect.map(inquiry(Servers.view(id)), ({ answers }) =>
    Array.map(answers, ({ check, isAnswering }) => [check, isAnswering] as const),
  );

const told = (id: CustomerId) => inquiry(ofAccount(id)(Network.issuesOfServices("en")));
const noticed = (who: Reader) =>
  Effect.map(
    inquiry(Network.notices(who)),
    Array.map(({ phase, title }) => `${title.text}: ${phase}`),
  );
const titlesOf = (issues: ReadonlyArray<ServiceIssue>) => Array.map(issues, ({ title }) => title.text);

layer(World.layer, { buildPerTest: true })("The state of the network", (test) => {
  test.effect("is told with the name of a server only if it has one for customers", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      const id = yield* tell(serverId);
      yield* tell(null, { title: { en: "Maintenance" }, startsAt: DateTime.add(now, { days: 3 }) });
      yield* operation(Network.editIssue(id, yield* issueOn(serverId, { status: "resolved", endsAt: now })));
      const seen = Effect.map(inquiry(Network.issueList(reader())), ({ entries }) =>
        Array.map(entries, ({ server, status, title }) => [title.text, status, server]),
      );
      assert.deepStrictEqual(yield* seen, [
        ["Maintenance", "investigating", null],
        ["Outage", "resolved", null],
      ]);
      yield* change(serverId, { publicName: "Web 1" });
      assert.deepStrictEqual(yield* seen, [
        ["Maintenance", "investigating", null],
        ["Outage", "resolved", "Web 1"],
      ]);
      const { entries } = yield* inquiry(Network.issueList(reader()));
      yield* Effect.forEach(entries, (entry) => {
        assert.notProperty(entry, "serverId");
        return Schema.encodeEffect(NetworkIssueView)(entry);
      });
    }),
  );

  test.effect("is for those whom the operator lets see it, also in feeds", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.setRules({ networkReaders: "customers" });
      assert.deepStrictEqual(yield* given(reader()), ["Unauthorized", "Unauthorized", "Unauthorized"]);
      assert.deepStrictEqual(yield* given(reader(id)), ["done", "done", "done"]);
      yield* World.setRules({ networkReaders: "nobody" });
      assert.deepStrictEqual(yield* given(reader(id)), ["NotFound", "NotFound", "NotFound"]);
    }),
  );

  test.effect("is told on every page to those whom it concerns", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* tell(serverId);
      yield* tell(null, {
        title: { en: "New switches" },
        status: "scheduled",
        startsAt: DateTime.add(now, { days: 6 }),
      });
      assert.deepStrictEqual(yield* noticed(reader()), ["Outage: current", "New switches: planned"]);
      assert.deepStrictEqual(yield* noticed(reader(customerId)), ["Outage: current", "New switches: planned"]);
      assert.deepStrictEqual(yield* noticed(reader(other)), ["New switches: planned"]);
      // Who may not know which services there are does not learn it here.
      const contact: Reader = { language: "en", customer: { id: customerId, seesServices: false } };
      assert.deepStrictEqual(yield* noticed(contact), ["New switches: planned"]);

      yield* World.setRules({ networkReaders: "customers" });
      assert.deepStrictEqual(yield* noticed(reader()), []);
      assert.deepStrictEqual(yield* noticed(reader(other)), ["New switches: planned"]);
      yield* World.setRules({ networkReaders: "nobody" });
      assert.deepStrictEqual(yield* noticed(reader(customerId)), ["Outage: current"]);
      assert.deepStrictEqual(yield* noticed(reader(other)), []);
    }),
  );

  test.effect("is told from seven days before until it is over", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: customerId } = yield* World.addCustomer();
      const planned = { status: "scheduled", startsAt: DateTime.add(now, { days: 8 }) } as const;
      const night = yield* tell(null, {
        ...planned,
        title: { en: "One night" },
        endsAt: DateTime.add(planned.startsAt, { hours: 2 }),
      });
      const open = yield* tell(null, { ...planned, title: { en: "No end known" } });
      const seen = noticed(reader(customerId));
      const phases = Effect.map(inquiry(Network.issueList(reader())), ({ entries }) =>
        Array.map(entries, ({ phase }) => phase),
      );
      assert.deepStrictEqual(yield* seen, []);
      assert.deepStrictEqual(yield* phases, ["planned", "planned"]);
      yield* TestClock.adjust("25 hours");
      assert.deepStrictEqual(yield* seen, ["One night: planned", "No end known: planned"]);
      yield* TestClock.adjust("7 days");
      assert.deepStrictEqual(yield* seen, ["One night: current", "No end known: current"]);
      // Nobody has said that the work is done, but it was planned until now.
      yield* TestClock.adjust("2 hours");
      assert.deepStrictEqual(yield* seen, ["No end known: current"]);
      assert.deepStrictEqual(yield* phases, ["current", "over"]);

      const begun = { startsAt: planned.startsAt, endsAt: DateTime.add(planned.startsAt, { hours: 2 }) };
      yield* operation(Network.editIssue(night, yield* issueOn(null, { ...begun, status: "in_progress" })));
      assert.lengthOf(yield* seen, 2);
      yield* operation(Network.editIssue(night, yield* issueOn(null, { ...begun, status: "resolved" })));
      yield* operation(Network.editIssue(open, yield* issueOn(null, { ...begun, status: "resolved" })));
      assert.deepStrictEqual(yield* seen, []);
    }),
  );

  test.effect("reaches whoever has a running service on the server, and nobody else", () =>
    Effect.gen(function* () {
      yield* World.setRules({ networkReaders: "nobody" });
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const other = yield* World.addCustomer("Grace Hopper");
      const id = yield* tell(serverId);
      yield* tell(null, { title: { en: "Elsewhere" } });
      const [found] = yield* told(customerId);
      assert.deepStrictEqual(found?.services, [service.id]);
      assert.deepStrictEqual(titlesOf(yield* told(customerId)), ["Outage"]);
      assert.deepStrictEqual(yield* told(other.id), []);
      yield* Writer.use((writer) => writer.update(services).set({ status: "terminated" })).pipe(operation);
      assert.deepStrictEqual(yield* told(customerId), []);
      yield* Writer.use((writer) => writer.update(services).set({ status: "suspended" })).pipe(operation);
      assert.lengthOf(yield* told(customerId), 1);
      yield* operation(Network.editIssue(id, yield* issueOn(serverId, { status: "resolved" })));
      assert.deepStrictEqual(yield* told(customerId), []);
    }),
  );

  test.effect("says what answers, and since when", () =>
    Effect.gen(function* () {
      const { id } = yield* onlyServer;
      const { look, silent } = yield* outside;
      yield* change(id, { checks: ["web", "ftp"], publicName: "Web 1" });
      assert.deepStrictEqual(yield* answersOf(id), []);
      yield* look;
      assert.deepStrictEqual(yield* answersOf(id), [
        ["web", true],
        ["ftp", true],
      ]);
      const before = yield* inquiry(Network.serverList(reader()));
      yield* World.setDay("2025-01-16");
      MutableHashMap.set(silent, 21, true);
      yield* look;
      yield* World.setDay("2025-01-17");
      yield* look;
      const [server] = yield* inquiry(Network.serverList(reader()));
      assert.isDefined(server);
      assert.strictEqual(server.name, "Web 1");
      const [web, ftp] = server.answers;
      assert.deepStrictEqual(web, before[0]?.answers[0]);
      assert.deepStrictEqual(ftp, {
        check: "ftp",
        isAnswering: false,
        since: DateTime.makeUnsafe("2025-01-16T12:00:00Z"),
      });
      // What is asked no longer is forgotten, and the rest stays.
      yield* change(id, { checks: ["web", "mail"] });
      assert.deepStrictEqual(yield* answersOf(id), [["web", true]]);
      yield* change(id, { publicName: "" });
      assert.deepStrictEqual(yield* inquiry(Network.serverList(reader())), []);
    }),
  );

  test.effect("is counted in halves of an hour for a day, and every other system stands beside it", () =>
    Effect.gen(function* () {
      const { id } = yield* onlyServer;
      const { look, silent } = yield* outside;
      yield* change(id, { checks: ["web"] });
      const systems = Effect.map(inquiry(Systems.list), (all) =>
        Array.map(all, ({ slots, state, what }) => [what._tag, state, Array.dedupeAdjacent(slots)] as const),
      );
      const [panel, web] = yield* systems;
      assert.deepStrictEqual(panel, ["Panel", null, ["unasked"]]);
      assert.deepStrictEqual(web, ["Server", null, ["unasked"]]);

      yield* look;
      yield* TestClock.adjust("30 minutes");
      yield* look;
      MutableHashMap.set(silent, 443, true);
      yield* look;
      assert.deepStrictEqual((yield* systems)[1], ["Server", "failing", ["unasked", "answered", "silent"]]);
      const [, last] = yield* inquiry(Systems.list);
      assert.lengthOf(last?.slots ?? [], slotsShown);
      assert.deepStrictEqual(last?.answered?.at, yield* DateTime.now);

      MutableHashMap.clear(silent);
      yield* TestClock.adjust("1 day");
      yield* look;
      assert.deepStrictEqual((yield* systems)[1], ["Server", "good", ["unasked", "answered"]]);
      const { read } = yield* Database;
      // What is over for a day is not kept.
      assert.strictEqual(yield* read.$count(serverSoundings), 1);

      yield* World.setRules({ watchServers: false });
      assert.notInclude(
        Array.map(yield* systems, ([tag]) => tag),
        "Server",
      );
    }),
  );

  test.effect("is told to the staff once when a server falls silent, and once when it answers again", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Ada");
      const { id } = yield* onlyServer;
      const { look, silent } = yield* outside;
      yield* change(id, { name: "web1", checks: ["web", "mail", "ftp"] });
      const activities = Effect.map(inquiry(Logs.activities({})), ({ entries }) =>
        Array.map(entries, ({ activity }) => activity),
      );
      const { length } = yield* activities;
      const news = Effect.map(activities, (all) => Array.reverse(Array.dropRight(all, length)));
      const silences = Effect.map(inquiry(Health.state), ({ findings }) =>
        Array.filter(findings, ({ _tag }) => _tag === "ServerSilent"),
      );
      // That a new server answers is no news.
      yield* look;
      assert.deepStrictEqual(yield* news, []);
      assert.include((yield* inquiry(Health.state)).fine, "ServerSilent");

      MutableHashMap.set(silent, 443, true);
      MutableHashMap.set(silent, 21, true);
      const since = yield* DateTime.now;
      yield* look;
      yield* TestClock.adjust("5 minutes");
      yield* look;
      const fell = { _tag: "ServerSilent", serverId: id, name: "web1", checks: ["web", "ftp"] } as const;
      assert.deepStrictEqual(yield* news, [fell]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffServer"), 1);
      assert.deepStrictEqual(yield* silences, [{ ...Struct.omit(fell, ["serverId"]), id, since }]);

      MutableHashMap.remove(silent, 21);
      yield* look;
      const rose = { _tag: "ServerAnswering", serverId: id, name: "web1", checks: ["ftp"] } as const;
      assert.deepStrictEqual(yield* news, [fell, rose]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffServer"), 2);
      assert.deepStrictEqual(yield* silences, [{ ...Struct.omit(fell, ["serverId"]), checks: ["web"], id, since }]);

      // Nobody knows how a server is that is not looked at.
      yield* World.setRules({ watchServers: false });
      assert.deepStrictEqual(yield* silences, []);
      assert.notInclude((yield* inquiry(Health.state)).fine, "ServerSilent");
    }),
  );

  test.effect("asks no server while the operator does not want it", () =>
    Effect.gen(function* () {
      const { id } = yield* onlyServer;
      const { look, vitals } = yield* outside;
      yield* change(id, { checks: ["web"], statusUrl: new URL("https://one.example.net/status.json") });
      MutableRef.set(vitals, { load: 0.5, startedAt: DateTime.makeUnsafe("2024-12-01T00:00:00Z"), storage: null });
      yield* World.setRules({ watchServers: false });
      yield* look;
      assert.deepStrictEqual(yield* answersOf(id), []);
      assert.isNull((yield* inquiry(Servers.view(id))).vitals);
      yield* World.setRules({ watchServers: true });
      yield* look;
      assert.deepStrictEqual(yield* answersOf(id), [["web", true]]);
    }),
  );

  test.effect("has what a server tells, for as long as it does", () =>
    Effect.gen(function* () {
      const { id } = yield* onlyServer;
      const { look, vitals } = yield* outside;
      yield* change(id, { statusUrl: new URL("https://one.example.net/status.json") });
      const stored = Effect.map(inquiry(Servers.view(id)), (view) => view.vitals);
      const startedAt = DateTime.makeUnsafe("2024-12-01T00:00:00Z");
      const storage = { used: 1000, size: 4000 };
      MutableRef.set(vitals, { load: 0.5, startedAt, storage });
      yield* look;
      assert.deepStrictEqual(yield* stored, { load: 0.5, startedAt, storage });
      // The begin follows from a rounded uptime and does not move for that.
      MutableRef.set(vitals, { load: 0.5, startedAt: DateTime.add(startedAt, { seconds: 3 }), storage });
      yield* look;
      assert.deepStrictEqual(yield* stored, { load: 0.5, startedAt, storage });
      MutableRef.set(vitals, { load: 2, startedAt, storage });
      yield* look;
      assert.deepStrictEqual(yield* stored, { load: 2, startedAt, storage });
      yield* change(id, { publicName: "Web 1" });
      const [seen] = yield* inquiry(Network.serverList(reader()));
      assert.deepStrictEqual(seen?.vitals, { load: 2, startedAt });
      yield* change(id, { publicName: "" });
      MutableRef.set(vitals, null);
      yield* look;
      assert.isNull(yield* stored);
      MutableRef.set(vitals, { load: 2, startedAt, storage });
      yield* change(id, { statusUrl: null });
      yield* look;
      assert.isNull(yield* stored);
    }),
  );

  test.effect("is new in a feed whenever an entry has changed", () =>
    Effect.gen(function* () {
      const id = yield* tell(null);
      const issue = yield* issueOn(null, { status: "resolved" });
      const first = yield* inquiry(Feeds.network(reader()));
      assert.include(first, ">Outage (Investigating)</title>");
      yield* World.setDay("2025-01-20");
      yield* operation(Network.editIssue(id, issue));
      const second = yield* inquiry(Feeds.network(reader()));
      assert.include(second, ">Outage (Resolved)</title>");
      assert.include(second, "<updated>2025-01-20T12:00:00.000Z</updated>");
    }),
  );
});
