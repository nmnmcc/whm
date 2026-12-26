import { assert, layer } from "@effect/vitest";
import {
  Array,
  DateTime,
  Duration,
  Effect,
  MutableHashMap,
  MutableRef,
  Option,
  Order,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";
import { TestClock } from "effect/testing";

import { CalendarDate } from "#domain/CalendarDate";
import type { FollowingInput } from "#domain/Following";
import type { CustomerId, NetworkIssueId, ServerId } from "#domain/Ids";
import {
  type IssueUpdateInput,
  type NetworkIssueEdit,
  NetworkIssuePage,
  NetworkIssueView,
} from "#domain/NetworkIssues";
import type { ServerEdit, Vitals } from "#domain/Servers";
import { slotsShown } from "#domain/Systems";
import { Email, HostName } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import { serverSoundings, services } from "#server/database/schema/index";
import * as Feeds from "#server/Feeds";
import * as Following from "#server/Following";
import * as Health from "#server/Health";
import * as Logs from "#server/Logs";
import * as Mails from "#server/Mails";
import { unreachable } from "#server/modules/ModuleError";
import { Probe } from "#server/modules/Probe";
import * as Network from "#server/Network";
import { inquiry, known, ofAccount, Office, operation } from "#server/Operation";
import type { Reader } from "#server/Readers";
import * as Servers from "#server/Servers";
import * as Systems from "#server/Systems";
import * as Watching from "#server/Watching";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const reader = (id: CustomerId | null = null): Reader => ({
  language: "en",
  customer: id === null ? null : { id, seesServices: true },
});

const onlyServer = Effect.flatMap(Database, ({ read }) => known(read.query.servers.findFirst()));

const update: IssueUpdateInput = {
  status: "investigating",
  body: { en: "We work on it." },
  endsAt: null,
  nextAt: null,
  isMailed: false,
};
const issueOn = (serverId: ServerId | null, values: Partial<NetworkIssueEdit> = {}) =>
  Effect.map(DateTime.now, (now): NetworkIssueEdit => ({
    title: { en: "Outage" },
    kind: "outage",
    serverId,
    parts: [],
    priority: "high",
    startsAt: now,
    ...values,
  }));
/** Adds an issue and tells of it at once. */
const begin = (serverId: ServerId | null, values?: Partial<NetworkIssueEdit>, first: Partial<IssueUpdateInput> = {}) =>
  Effect.flatMap(issueOn(serverId, values), (issue) =>
    operation(Network.addIssue({ ...issue, update: { ...update, ...first } })),
  );
const tell = (id: NetworkIssueId, values: Partial<IssueUpdateInput>) =>
  operation(Network.tell(id, { ...update, ...values }));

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
    answerOf(inquiry(Network.openIssues(who))),
    answerOf(inquiry(Network.pastIssues(who))),
    answerOf(inquiry(Network.serverList(who))),
    answerOf(inquiry(Feeds.network(who))),
    answerOf(inquiry(Feeds.maintenance(who))),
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
const titlesOf = (issues: ReadonlyArray<NetworkIssueView>) => Array.map(issues, ({ title }) => title.text);

layer(World.layer, { buildPerTest: true })("The state of the network", (test) => {
  test.effect("is told with the name of a server only if it has one for customers", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      yield* begin(serverId);
      yield* begin(null, { title: { en: "Maintenance" }, startsAt: DateTime.add(now, { days: 3 }) });
      const seen = Effect.map(
        inquiry(Network.openIssues(reader())),
        Array.map(({ phase, server, title }) => [title.text, phase, server]),
      );
      assert.deepStrictEqual(yield* seen, [
        ["Outage", "current", null],
        ["Maintenance", "planned", null],
      ]);
      yield* change(serverId, { publicName: "Web 1" });
      assert.deepStrictEqual(yield* seen, [
        ["Outage", "current", "Web 1"],
        ["Maintenance", "planned", null],
      ]);
      yield* Effect.forEach(yield* inquiry(Network.openIssues(reader())), (entry) => {
        assert.notProperty(entry, "serverId");
        return Schema.encodeEffect(NetworkIssueView)(entry);
      });
    }),
  );

  test.effect("has a course, of which every step stays as it was told", () =>
    Effect.gen(function* () {
      const startsAt = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      yield* change(serverId, { checks: ["web"], publicName: "Web 1" });
      const { look } = yield* outside;
      yield* look;
      const id = yield* begin(serverId, { parts: ["mail"] }, { nextAt: DateTime.add(startsAt, { hours: 1 }) });
      yield* TestClock.adjust("40 minutes");
      const expected = DateTime.add(startsAt, { hours: 2 });
      yield* tell(id, { status: "identified", body: { en: "It is the disk." }, endsAt: expected });
      const page = Effect.tap(inquiry(Network.issue(id, reader())), Schema.encodeEffect(NetworkIssuePage));
      const underway = yield* page;
      assert.deepInclude(underway, {
        phase: "current",
        status: "identified",
        endsAt: expected,
        nextAt: null,
        parts: ["mail"],
      });
      assert.deepStrictEqual(
        Array.map(underway.answers, ({ check, isAnswering }) => [check, isAnswering]),
        [["web", true]],
      );
      yield* TestClock.adjust("40 minutes");
      yield* tell(id, { status: "resolved", body: { en: "It has a new disk." } });
      const over = yield* page;
      assert.deepInclude(over, { phase: "over", endsAt: DateTime.add(startsAt, { minutes: 80 }) });
      assert.deepStrictEqual(
        Array.map(over.updates, ({ body, postedAt, status }) => [
          status,
          body.text,
          DateTime.distance(startsAt, postedAt).pipe(Duration.toMinutes),
        ]),
        [
          ["resolved", "It has a new disk.", 80],
          ["identified", "It is the disk.", 40],
          ["investigating", "We work on it.", 0],
        ],
      );
      assert.lengthOf((yield* inquiry(Network.pastIssues(reader()))).entries, 1);
      assert.deepStrictEqual(yield* inquiry(Network.openIssues(reader())), []);
    }),
  );

  test.effect("is nothing to anybody but staff while an issue is a draft", () =>
    Effect.gen(function* () {
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const id = yield* operation(Network.addIssue({ ...(yield* issueOn(serverId)), update: null }));
      const who = reader(customerId);
      assert.strictEqual(yield* answerOf(inquiry(Network.issue(id, who))), "NotFound");
      assert.deepStrictEqual(yield* inquiry(Network.openIssues(who)), []);
      assert.deepStrictEqual(yield* noticed(who), []);
      assert.notInclude(yield* inquiry(Feeds.network(who)), "Outage");
      const root = yield* Desk.addAdmin("Root");
      assert.isNull((yield* inquiry(Network.issueRecord(id)).pipe(Desk.asAdmin(root))).status);
      yield* tell(id, {});
      assert.strictEqual((yield* inquiry(Network.issue(id, who))).status, "investigating");
    }),
  );

  test.effect("does not let an issue end before it began, and what was called off took no time", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const startsAt = DateTime.add(now, { days: 2 });
      const id = yield* begin(null, { kind: "maintenance", startsAt }, { status: "scheduled" });
      const refused = tell(id, { status: "scheduled", endsAt: now }).pipe(Effect.flip);
      assert.deepInclude(yield* refused, { _tag: "Refused", rule: "end_before_begin" });
      yield* tell(id, { status: "scheduled", endsAt: DateTime.add(startsAt, { hours: 1 }) });
      const later = yield* issueOn(null, { startsAt: DateTime.add(startsAt, { hours: 2 }) });
      const moved = operation(Network.editIssue(id, later)).pipe(Effect.flip);
      assert.deepInclude(yield* moved, { _tag: "Refused", rule: "end_before_begin" });
      yield* tell(id, { status: "resolved" });
      assert.deepInclude(yield* inquiry(Network.issue(id, reader())), { phase: "over", startsAt, endsAt: startsAt });
    }),
  );

  test.effect("says what was learned once that is published, and keeps the day of it", () =>
    Effect.gen(function* () {
      const id = yield* begin(null, {}, { status: "resolved" });
      const measures = [{ name: { en: "Watch the disk" }, day: CalendarDate.make("2025-02-01"), isDone: false }];
      const summarize = (body: string, isPublished: boolean) =>
        operation(Network.summarize(id, { body: { en: body }, measures, isPublished }));
      const seen = Effect.map(inquiry(Network.issue(id, reader())), ({ summary }) => summary);
      yield* summarize("The disk was full", false);
      assert.isNull(yield* seen);
      const publishedAt = yield* DateTime.now;
      yield* summarize("The disk was full.", true);
      yield* TestClock.adjust("1 day");
      yield* summarize("The disk with the logs was full.", true);
      const summary = yield* seen;
      assert.isNotNull(summary);
      assert.strictEqual(summary.body.text, "The disk with the logs was full.");
      assert.deepStrictEqual(summary.publishedAt, publishedAt);
      assert.deepStrictEqual(
        Array.map(summary.measures, ({ day, isDone, name }) => [name.text, day, isDone]),
        [["Watch the disk", "2025-02-01", false]],
      );
    }),
  );

  test.effect("is told of a server with the services that the reader has there and what disturbed it", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      yield* change(serverId, { publicName: "Web 1" });
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const startsAt = DateTime.subtract(now, { days: 3 });
      const endsAt = DateTime.add(startsAt, { hours: 2 });
      const long = DateTime.subtract(now, { days: 200 });
      yield* begin(serverId, { startsAt }, { status: "resolved", endsAt });
      yield* begin(serverId, { startsAt: long }, { status: "resolved", endsAt: DateTime.add(long, { hours: 1 }) });
      // Nobody knows yet when it is over, whatever is expected.
      yield* begin(serverId, { startsAt: now }, { endsAt: DateTime.add(now, { hours: 1 }) });
      yield* begin(serverId, { startsAt: DateTime.add(now, { days: 1 }) }, { status: "scheduled" });
      const [server] = yield* inquiry(Network.serverList(reader(customerId)));
      assert.deepStrictEqual(server?.disturbances, [
        { kind: "outage", startsAt, endsAt },
        { kind: "outage", startsAt: now, endsAt: null },
      ]);
      assert.deepStrictEqual(
        Array.map(server?.services ?? [], ({ id }) => id),
        [service.id],
      );
      assert.deepStrictEqual((yield* inquiry(Network.serverList(reader())))[0]?.services, []);
    }),
  );

  test.effect("shows an issue to whoever has a service there, though the network is for nobody", () =>
    Effect.gen(function* () {
      yield* World.setRules({ networkReaders: "nobody" });
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const id = yield* begin(serverId);
      const seen = yield* inquiry(Network.issue(id, reader(customerId)));
      assert.deepStrictEqual(
        Array.map(seen.services, (one) => one.id),
        [service.id],
      );
      assert.strictEqual(yield* answerOf(inquiry(Network.issue(id, reader(other)))), "NotFound");
      assert.strictEqual(yield* answerOf(inquiry(Network.issue(id, reader()))), "NotFound");
    }),
  );

  test.effect("puts planned work into calendars, and keeps to their format", () =>
    Effect.gen(function* () {
      const startsAt = DateTime.makeUnsafe("2025-02-01T01:00:00Z");
      const { id: serverId } = yield* onlyServer;
      yield* change(serverId, { publicName: "Web 1" });
      const id = yield* begin(
        serverId,
        { kind: "maintenance", title: { en: "Disks, cables; more" }, startsAt },
        {
          status: "scheduled",
          body: { en: `First line\n\nEND:VEVENT ${String.repeat(100)("ä")}` },
          endsAt: DateTime.add(startsAt, { hours: 2 }),
        },
      );
      const other = yield* begin(null, { kind: "maintenance", title: { en: "Other work" }, startsAt });
      yield* begin(null);
      const all = yield* inquiry(Feeds.maintenance(reader()));
      const lines = String.split(all, "\r\n");
      const encoder = new TextEncoder();
      assert.isTrue(Array.every(lines, (line) => encoder.encode(line).length <= 75));
      assert.lengthOf(
        Array.filter(lines, (line) => line === "END:VEVENT"),
        2,
      );
      const written = String.split(String.replaceAll("\r\n ", "")(all), "\r\n");
      assert.includeMembers(
        [...written],
        [
          `UID:${id}`,
          "DTSTART:20250201T010000Z",
          "DTEND:20250201T030000Z",
          "SUMMARY:Disks\\, cables\\; more",
          `DESCRIPTION:First line END:VEVENT ${String.repeat(100)("ä")}`,
          "LOCATION:Web 1",
        ],
      );
      const only = yield* inquiry(Feeds.maintenance(reader(), other));
      assert.include(only, "SUMMARY:Other work");
      assert.notInclude(only, "Disks");
    }),
  );

  test.effect("is for those whom the operator lets see it, also in feeds", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.setRules({ networkReaders: "customers" });
      assert.deepStrictEqual(
        yield* given(reader()),
        Array.makeBy(5, () => "Unauthorized"),
      );
      assert.deepStrictEqual(
        yield* given(reader(id)),
        Array.makeBy(5, () => "done"),
      );
      yield* World.setRules({ networkReaders: "nobody" });
      assert.deepStrictEqual(
        yield* given(reader(id)),
        Array.makeBy(5, () => "NotFound"),
      );
    }),
  );

  test.effect("is told on every page to those whom it concerns", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const { id: serverId } = yield* onlyServer;
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* begin(serverId);
      yield* begin(
        null,
        { title: { en: "New switches" }, startsAt: DateTime.add(now, { days: 6 }) },
        { status: "scheduled" },
      );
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
      const startsAt = DateTime.add(now, { days: 8 });
      const endsAt = DateTime.add(startsAt, { hours: 2 });
      const night = yield* begin(null, { startsAt, title: { en: "One night" } }, { status: "scheduled", endsAt });
      const open = yield* begin(null, { startsAt, title: { en: "No end known" } }, { status: "scheduled" });
      const seen = noticed(reader(customerId));
      const phases = Effect.map(
        inquiry(Network.openIssues(reader())),
        Array.map(({ phase }) => phase),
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
      assert.deepStrictEqual(yield* phases, ["current"]);
      assert.lengthOf((yield* inquiry(Network.pastIssues(reader()))).entries, 1);

      yield* tell(night, { status: "in_progress", endsAt });
      assert.lengthOf(yield* seen, 2);
      yield* tell(night, { status: "resolved" });
      yield* tell(open, { status: "resolved" });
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
      const id = yield* begin(serverId);
      yield* begin(null, { title: { en: "Elsewhere" } });
      const [found] = yield* told(customerId);
      assert.deepStrictEqual(
        Array.map(found?.services ?? [], (one) => one.id),
        [service.id],
      );
      assert.deepStrictEqual(titlesOf(yield* told(customerId)), ["Outage"]);
      assert.deepStrictEqual(yield* told(other.id), []);
      yield* Writer.use((writer) => writer.update(services).set({ status: "terminated" })).pipe(operation);
      assert.deepStrictEqual(yield* told(customerId), []);
      yield* Writer.use((writer) => writer.update(services).set({ status: "suspended" })).pipe(operation);
      assert.lengthOf(yield* told(customerId), 1);
      yield* tell(id, { status: "resolved" });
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
      const id = yield* begin(null);
      const first = yield* inquiry(Feeds.network(reader()));
      assert.include(first, ">Outage (Investigating)</title>");
      yield* World.setDay("2025-01-20");
      yield* tell(id, { status: "resolved" });
      const second = yield* inquiry(Feeds.network(reader()));
      assert.include(second, ">Outage (Resolved)</title>");
      assert.include(second, "<updated>2025-01-20T12:00:00.000Z</updated>");
    }),
  );
});

const wantsMail = (id: NetworkIssueId, values: Partial<IssueUpdateInput> = {}) =>
  tell(id, { isMailed: true, ...values });

/** The addresses that have got mails since they were asked for the last time. */
const reached = Effect.gen(function* () {
  yield* World.work;
  const written = yield* Post.addressesWritten;
  yield* Post.clear;
  return Array.sort(written, Order.String);
});

/** An installation with one server that customers know, on which only the first of two customers has a service. */
const company = Effect.gen(function* () {
  const { id: serverId } = yield* onlyServer;
  yield* change(serverId, { publicName: "Web 1" });
  const ada = yield* World.addCustomer("Ada", { email: Email.make("ada@example.com") });
  const grace = yield* World.addCustomer("Grace", { email: Email.make("grace@example.com") });
  yield* World.running(ada.id, yield* World.addProduct({ prices: { monthly: 1000 } }));
  yield* reached;
  return { ada: ada.id, grace: grace.id, serverId };
});

const following = (id: CustomerId) => inquiry(ofAccount(id)(Following.view));
/** Chooses something else in what an account follows, and leaves the rest as it is. */
const choose = (id: CustomerId, values: Partial<FollowingInput>) =>
  Effect.gen(function* () {
    const { news, people, servers } = yield* following(id);
    const chosen = {
      servers: Array.flatMap(servers, (server) => (server.isFollowed ? [server.id] : [])),
      news,
      readers: Array.flatMap(people, (person) => (person.isReader ? [person.id] : [])),
    };
    yield* World.onAccount(id, Following.choose({ ...chosen, ...values }));
  });

const stranger = Email.make("stranger@example.com");
const invite = (email = stranger) => Following.invite({ email, language: "de" }, reader());
/** What the link says that an address was sent to show that it is theirs. */
const invited = (email = stranger) =>
  Effect.gen(function* () {
    yield* invite(email);
    yield* World.work;
    const { language, text } = yield* Post.letterTo(email);
    assert.strictEqual(language, "de");
    yield* Post.clear;
    const [, token = ""] = Option.getOrThrow(String.match(/\/status\/follow\/(.+)/)(text));
    return Redacted.make(token);
  });

layer(Post.layer, { buildPerTest: true })("Mails about the network", (test) => {
  test.effect("go to those who have a service on the server, until somebody chooses otherwise", () =>
    Effect.gen(function* () {
      const { ada, grace, serverId } = yield* company;
      const id = yield* begin(serverId, {}, { isMailed: true });
      yield* World.work;
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.recipient, "ada@example.com");
      assert.include(letter.text, "We work on it.");
      assert.include(letter.text, `https://my.example/status/${id}`);
      assert.include(letter.text, "https://my.example/status?do=follow");
      yield* Post.clear;
      yield* tell(id, {});
      assert.deepStrictEqual(yield* reached, []);

      const seen = Effect.map(Effect.all([following(ada), following(grace)]), (both) =>
        Array.map(both, ({ servers }) => Array.map(servers, ({ isFollowed, name }) => [name, isFollowed])),
      );
      assert.deepStrictEqual(yield* seen, [[["Web 1", true]], [["Web 1", false]]]);
      yield* choose(grace, { servers: [serverId] });
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["ada@example.com", "grace@example.com"]);
      yield* choose(ada, { servers: [] });
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["grace@example.com"]);
      assert.deepStrictEqual(yield* seen, [[["Web 1", false]], [["Web 1", true]]]);
      yield* choose(grace, { news: ["maintenance", "summary"] });
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, []);

      // What is wrong everywhere concerns all who have a service.
      yield* begin(null, {}, { isMailed: true });
      assert.deepStrictEqual(yield* reached, ["ada@example.com"]);
      // A service that has ended is no reason to hear of its server.
      yield* choose(ada, { servers: [serverId] });
      yield* Writer.use((writer) => writer.update(services).set({ status: "terminated" })).pipe(operation);
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, []);
    }),
  );

  test.effect("go to the people of the account whom it has chosen", () =>
    Effect.gen(function* () {
      const { ada, serverId } = yield* company;
      yield* World.setRules({ chooseMails: true });
      const kim = yield* Desk.addContact(ada, { email: Email.make("kim@example.com") });
      const other = yield* Desk.addContact(ada, { email: Email.make("other@example.com"), copies: ["network"] });
      const id = yield* begin(serverId);
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["ada@example.com", "other@example.com"]);
      yield* choose(ada, { readers: [kim.id] });
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["kim@example.com"]);
      const { people } = yield* following(ada);
      assert.deepStrictEqual(
        Array.map(people, (person) => [person.id, person.isReader]),
        [
          ["owner", false],
          [kim.id, true],
          [other.id, false],
        ],
      );
      // The operator can keep it to itself what goes to an account.
      yield* World.setRules({ chooseMails: false });
      yield* choose(ada, { readers: [] });
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["ada@example.com"]);
    }),
  );

  test.effect("are offered only to those who can get them, and go to the owner if nobody else does", () =>
    Effect.gen(function* () {
      const { ada, serverId } = yield* company;
      yield* World.setRules({ chooseMails: true });
      const website = HostName.make("shop.example");
      const limited = yield* Desk.addMember(ada, { rights: { ...World.rightsTo("services"), website } });
      const { today } = yield* inquiry(Office);
      const kim = yield* Desk.addContact(ada, {
        email: Email.make("kim@example.com"),
        rights: { ...World.rightsTo("services"), until: today },
        copies: ["network"],
      });
      const { people } = yield* following(ada);
      assert.deepStrictEqual(Array.map(people, Struct.get("id")), ["owner", kim.id]);
      assert.strictEqual(yield* answerOf(choose(ada, { readers: [limited.id] })), "NotFound");
      yield* choose(ada, { readers: [kim.id] });

      // Once the time of the only reader is over, somebody has to hear of it nevertheless.
      yield* TestClock.adjust("2 days");
      const id = yield* begin(serverId);
      yield* World.onAccount(ada, Following.follow(id, true));
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["ada@example.com"]);
      // What was chosen for them stays for the day on which they are let in again.
      yield* choose(ada, { readers: ["owner"] });
      const contact = yield* known(
        Database.use(({ read }) => read.query.contacts.findFirst({ where: { id: kim.id } })),
      );
      assert.deepStrictEqual(contact.copies, ["network"]);
    }),
  );

  test.effect("are not chosen for servers and people of which the account knows nothing", () =>
    Effect.gen(function* () {
      const { ada, grace, serverId } = yield* company;
      const theirs = yield* Desk.addContact(ada, {});
      assert.strictEqual(yield* answerOf(choose(grace, { readers: [theirs.id] })), "NotFound");
      yield* change(serverId, { publicName: "" });
      assert.strictEqual(yield* answerOf(choose(grace, { servers: [serverId] })), "NotFound");
      const draft = yield* operation(Network.addIssue({ ...(yield* issueOn(serverId)), update: null }));
      assert.strictEqual(yield* answerOf(World.onAccount(grace, Following.follow(draft, true))), "NotFound");
    }),
  );

  test.effect("can be wanted for one issue alone, or for all but one", () =>
    Effect.gen(function* () {
      const { ada, grace, serverId } = yield* company;
      yield* World.setRules({ chooseMails: true });
      const id = yield* begin(serverId);
      const isFollowed = (customer: CustomerId) =>
        Effect.map(inquiry(ofAccount(customer)(Following.ofIssue(id))), (answer) => answer.isFollowed);
      assert.isTrue(yield* isFollowed(ada));
      assert.isFalse(yield* isFollowed(grace));
      yield* World.onAccount(ada, Following.follow(id, false));
      yield* choose(grace, { readers: [] });
      yield* World.onAccount(grace, Following.follow(id, true));
      assert.isFalse(yield* isFollowed(ada));
      // Nobody would have got them, so the owner does again.
      assert.isTrue(yield* isFollowed(grace));
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, ["grace@example.com"]);
      yield* begin(serverId, {}, { isMailed: true });
      assert.deepStrictEqual(yield* reached, ["ada@example.com"]);
    }),
  );

  test.effect("reach only those with a service on the server while the network is for nobody", () =>
    Effect.gen(function* () {
      const { ada, grace, serverId } = yield* company;
      yield* choose(grace, { servers: [serverId] });
      yield* World.setRules({ networkReaders: "nobody" });
      yield* begin(serverId, {}, { isMailed: true });
      yield* World.work;
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.recipient, "ada@example.com");
      assert.notInclude(letter.text, "do=follow");
      yield* Post.clear;
      yield* begin(null, {}, { isMailed: true });
      assert.deepStrictEqual(yield* reached, []);
      assert.strictEqual(yield* answerOf(following(ada)), "NotFound");
    }),
  );

  test.effect("remind of planned work seven days before and the day before, once each", () =>
    Effect.gen(function* () {
      const { serverId } = yield* company;
      const work = { kind: "maintenance", startsAt: DateTime.makeUnsafe("2025-01-26T01:00:00Z") } as const;
      yield* begin(serverId, work, { status: "scheduled", isMailed: true });
      const off = yield* begin(serverId, work, { status: "scheduled" });
      assert.lengthOf(yield* reached, 1);
      yield* tell(off, { status: "resolved" });
      const days = ["2025-01-18", "2025-01-19", "2025-01-20", "2025-01-24", "2025-01-25", "2025-01-26"];
      const counts = yield* Effect.forEach(days, (day) =>
        Effect.gen(function* () {
          yield* World.setDay(day);
          assert.strictEqual(yield* World.dailyWork, 0);
          assert.strictEqual(yield* World.dailyWork, 0);
          return (yield* reached).length;
        }),
      );
      assert.deepStrictEqual(counts, [0, 1, 0, 0, 1, 0]);
    }),
  );

  test.effect("do not remind of work whose mail went out on that day", () =>
    Effect.gen(function* () {
      const { serverId } = yield* company;
      const startsAt = DateTime.add(yield* DateTime.now, { days: 3 });
      yield* begin(serverId, { kind: "maintenance", startsAt }, { status: "scheduled", isMailed: true });
      assert.lengthOf(yield* reached, 1);
      yield* World.dailyWork;
      assert.deepStrictEqual(yield* reached, []);
    }),
  );

  test.effect("say what was learned to those who want to know, once", () =>
    Effect.gen(function* () {
      const { ada, serverId } = yield* company;
      const id = yield* begin(serverId, {}, { status: "resolved" });
      const summarize = (isPublished: boolean) =>
        operation(Network.summarize(id, { body: { en: "The disk was full." }, measures: [], isPublished }));
      yield* choose(ada, { news: ["summary"] });
      yield* summarize(false);
      assert.deepStrictEqual(yield* reached, []);
      yield* summarize(true);
      yield* World.work;
      assert.include((yield* Post.onlyLetter).text, "The disk was full.");
      yield* Post.clear;
      yield* summarize(true);
      assert.deepStrictEqual(yield* reached, []);
    }),
  );

  test.effect("go to strangers once they have shown that the address is theirs, until they leave", () =>
    Effect.gen(function* () {
      const { ada, serverId } = yield* company;
      const id = yield* begin(serverId);
      yield* choose(ada, { servers: [] });
      const token = yield* invited();
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, []);

      const made = Redacted.make(World.forged(Redacted.value(token)));
      World.isWith(yield* Effect.flip(Following.confirm(made)), { rule: "link_expired" });
      yield* Following.confirm(token);
      yield* Following.confirm(token);
      // Whoever has the link cannot fill the log with it.
      const { entries } = yield* inquiry(Logs.activities({}));
      assert.lengthOf(
        Array.filter(entries, ({ activity }) => activity._tag === "FollowerAdded"),
        1,
      );
      yield* wantsMail(id);
      yield* World.work;
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.recipient, stranger);
      assert.strictEqual(letter.language, "de");
      const link = letter.unsubscribe?.href ?? "";
      const own = String.replace(/^.*\//, "")(link);
      const seen = inquiry(Mails.subscription(own));
      assert.deepStrictEqual(yield* seen, { _tag: "Network", email: stranger, isFollowed: true });
      // There is no account whose news it could choose.
      World.isWith(yield* Effect.flip(Mails.chooseNews(own, "all")), { _tag: "NotFound" });
      yield* Mails.unsubscribe(own);
      assert.deepStrictEqual(yield* seen, { _tag: "Network", email: stranger, isFollowed: false });
      yield* Post.clear;
      yield* wantsMail(id);
      assert.deepStrictEqual(yield* reached, []);
    }),
  );

  test.effect(
    "do not go twice to a stranger who has an account, nor to strangers when the network is not for all",
    () =>
      Effect.gen(function* () {
        const { serverId } = yield* company;
        yield* Following.confirm(yield* invited());
        yield* Following.confirm(yield* invited(Email.make("ada@example.com")));
        yield* begin(serverId, {}, { isMailed: true });
        assert.deepStrictEqual(yield* reached, ["ada@example.com", stranger]);
        yield* World.setRules({ networkReaders: "customers" });
        yield* begin(serverId, {}, { isMailed: true });
        assert.deepStrictEqual(yield* reached, ["ada@example.com"]);
        assert.strictEqual(yield* answerOf(invite()), "Unauthorized");
      }),
  );

  test.effect("ask a stranger with a link that ends after a day, and not as often as somebody else likes", () =>
    Effect.gen(function* () {
      const token = yield* invited();
      yield* invite();
      yield* invite();
      assert.strictEqual(yield* answerOf(invite()), "TooMany");
      yield* TestClock.adjust("25 hours");
      World.isWith(yield* Effect.flip(Following.confirm(token)), { rule: "link_expired" });
    }),
  );
});
