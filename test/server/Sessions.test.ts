/** Where people are signed in, for how long, and from where staff get in. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Redacted, Ref, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Forbidden, NotFound, Refused } from "#domain/Errors";
import type { AdminId, UserId } from "#domain/Ids";
import { Network } from "#domain/Network";
import type { Person } from "#domain/Person";
import type { Device } from "#domain/Sessions";
import { Email } from "#domain/Text";
import { Actor, type ActorKind, inPerson, system } from "#server/Actor";
import * as Arrivals from "#server/Arrivals";
import * as Entrance from "#server/Entrance";
import * as Logs from "#server/Logs";
import { inquiry, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Settings from "#server/Settings";
import * as Staff from "#server/Staff";

import { goInto } from "../support/desk.ts";
import * as World from "../support/world.ts";

const office = "198.51.100.7";
const elsewhere = "203.0.113.9";
const root = Email.make("root@example.com");
const password = Redacted.make("correct horse battery");
const install = World.installed({ name: "Root", email: root, password });

const firefox: Device = { browser: "Firefox", system: "Linux" };
const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
const asAdmin = ({ id }: { readonly id: AdminId }, ip = office) => as(inPerson(id, ip));
const asUser = ({ id }: { readonly id: UserId }) => as({ _tag: "User", id, contactId: null, ip: elsewhere });

/** Signs somebody in with a browser that has kept who used it before. */
const begin = (
  person: Person,
  by: ReadonlyArray<string> = [person.id],
  ip = office,
  at: DateTime.Utc = DateTime.makeUnsafe(0),
) =>
  operation(Sessions.begin(person, ["password"])).pipe(
    as({ _tag: "Guest", ip }),
    Effect.provideService(Arrivals.Arrival, { device: firefox, before: Array.map(by, (id) => ({ id, at })) }),
  );

/** Who has used a browser before, by its note. */
const readers = (note: Redacted.Redacted) =>
  Effect.map(Arrivals.read("", note), ({ before }) => Array.map(before, Struct.get("id")));

const placesOf = (person: Person, here: Redacted.Redacted | null = null) => inquiry(Sessions.list(person, here));

/** Of which new browsers people were told. */
const told = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return Array.flatMap(yield* Ref.get(mails), (message) =>
    message._tag === "NewSignIn" ? [Struct.pick(message, ["device", "ip", "realm"])] : [],
  );
});

/** Why something was refused, or how else it ended. */
const outcome = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error) =>
      Schema.is(Refused)(error)
        ? error.rule
        : Schema.is(NotFound)(error)
          ? "not found"
          : Schema.is(Forbidden)(error)
            ? error.why
            : "failed",
    onSuccess: () => "done",
  });

const isStaff = (token: Redacted.Redacted, ip = office) => Effect.map(Sessions.staffOf(token, ip), Option.isSome);

layer(World.layer, { buildPerTest: true })("Being signed in", (test) => {
  test.effect("is told for every place, and ends in one of them or in all others", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const person = yield* World.ownerOf(customer.id);
      const first = yield* begin(person);
      yield* TestClock.adjust("10 minutes");
      const second = yield* begin(person, [], elsewhere);
      const third = yield* begin(person);

      const places = yield* placesOf(person, second);
      assert.deepStrictEqual(Array.map(places, Struct.pick(["account", "device", "ip", "isHere"])), [
        { account: { id: customer.id, name: customer.name }, device: firefox, ip: office, isHere: false },
        { account: { id: customer.id, name: customer.name }, device: firefox, ip: elsewhere, isHere: true },
        { account: { id: customer.id, name: customer.name }, device: firefox, ip: office, isHere: false },
      ]);

      const [latest] = places;
      const stranger = yield* World.ownerOf((yield* World.addCustomer("Alan Turing")).id);
      const ending = (whose: Person) =>
        latest === undefined ? Effect.succeed("nothing") : outcome(operation(Sessions.endOne(whose, latest.id)));
      assert.strictEqual(yield* ending(stranger).pipe(asUser(stranger)), "not found");
      assert.strictEqual(yield* ending(person).pipe(asUser(person)), "done");
      assert.strictEqual(yield* ending(person).pipe(asUser(person)), "not found");
      assert.isTrue(Option.isNone(yield* Sessions.userOf(third)));

      yield* operation(Sessions.endOthers(person, second)).pipe(asUser(person));
      assert.isTrue(Option.isNone(yield* Sessions.userOf(first)));
      assert.isTrue(Option.isSome(yield* Sessions.userOf(second)));
      yield* operation(Sessions.endOthers(person, second)).pipe(asUser(person));

      const { entries } = yield* inquiry(Logs.activities({}));
      assert.deepStrictEqual(
        Array.flatMap(entries, ({ activity }) => (activity._tag === "RecordSaved" ? [] : [activity])),
        [
          { _tag: "SessionsEnded", name: customer.name, sessions: 1 },
          { _tag: "SessionsEnded", name: customer.name, sessions: 1 },
          { _tag: "SignedIn", device: firefox, ways: ["password"] },
          { _tag: "SignedIn", device: firefox, ways: ["password"] },
          { _tag: "SignedIn", device: firefox, ways: ["password"] },
        ],
      );
    }),
  );

  test.effect("ends for a colleague where whoever manages administrators says so", () =>
    Effect.gen(function* () {
      const boss = yield* install;
      const customer = yield* World.addCustomer();
      const token = yield* begin(boss);
      const acting = yield* goInto(customer.id, boss.id, token, { minutes: 480 }).pipe(asAdmin(boss));
      assert.isTrue(Option.isSome(yield* Sessions.customerOf(acting, office)));

      const [, own] = yield* inquiry(Staff.sessions(boss.id, token)).pipe(asAdmin(boss));
      assert.strictEqual(own?.isHere, true);
      if (own !== undefined) yield* operation(Staff.endSession(boss.id, own.id)).pipe(asAdmin(boss));
      assert.isFalse(yield* isStaff(token));
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(acting, office)), "who is out acts for nobody");
    }),
  );

  test.effect("lets nobody act for a customer for longer than they are signed in themselves", () =>
    Effect.gen(function* () {
      const boss = yield* install;
      const customer = yield* World.addCustomer();
      yield* operation(Settings.save({ staffSessionHours: 1 })).pipe(asAdmin(boss));
      const token = yield* begin(boss);
      yield* TestClock.adjust("50 minutes");
      const acting = yield* goInto(customer.id, boss.id, token, { minutes: 480 }).pipe(asAdmin(boss));
      assert.isTrue(Option.isSome(yield* Sessions.customerOf(acting, office)));
      yield* TestClock.adjust("20 minutes");
      assert.isFalse(yield* isStaff(token));
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(acting, office)), "an hour after they signed in");
    }),
  );

  test.effect("goes on for whoever acts for a customer, as they are there", () =>
    Effect.gen(function* () {
      const boss = yield* install;
      const customer = yield* World.addCustomer();
      yield* operation(Settings.save({ staffIdleMinutes: 30 })).pipe(asAdmin(boss));
      const token = yield* begin(boss);
      // To begin with it is a use of the session as well, which is not noted every time otherwise.
      yield* TestClock.adjust("4 minutes");
      assert.isTrue(yield* isStaff(token));
      const acting = yield* goInto(customer.id, boss.id, token, { minutes: 480 }).pipe(asAdmin(boss));
      yield* TestClock.adjust("28 minutes");
      assert.isTrue(Option.isSome(yield* Sessions.customerOf(acting, office)), "28 minutes after it began");
      yield* Effect.forEach(Array.range(1, 6), () =>
        Effect.gen(function* () {
          yield* TestClock.adjust("10 minutes");
          assert.isTrue(Option.isSome(yield* Sessions.customerOf(acting, office)));
        }),
      );
      assert.isTrue(yield* isStaff(token), "after an hour for the customer alone");
      yield* TestClock.adjust("40 minutes");
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(acting, office)));
      assert.isFalse(yield* isStaff(token));
    }),
  );

  test.effect("is told to whoever has not used a browser before, but not the first time", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const person = yield* World.ownerOf(customer.id);
      const boss = yield* install;
      yield* begin(person, []);
      yield* begin(boss, []);
      assert.deepStrictEqual(yield* told, []);
      yield* begin(person, [boss.id, person.id]);
      assert.deepStrictEqual(yield* told, []);
      yield* begin(person, [boss.id], elsewhere);
      yield* begin(boss, [person.id]);
      assert.deepStrictEqual(yield* told, [
        { device: firefox, ip: elsewhere, realm: "customer" },
        { device: firefox, ip: office, realm: "staff" },
      ]);
    }),
  );

  test.effect("is told again of every browser once somebody was signed out everywhere", () =>
    Effect.gen(function* () {
      const person = yield* World.ownerOf((yield* World.addCustomer()).id);
      const here = yield* begin(person, []);
      yield* begin(person);
      assert.deepStrictEqual(yield* told, []);
      // Somebody else may have been in one of them. Its note would keep the next time from being told.
      yield* operation(Sessions.endOthers(person, here)).pipe(asUser(person));
      yield* begin(person);
      assert.lengthOf(yield* told, 1);
      yield* begin(person, [person.id], office, yield* DateTime.now);
      assert.lengthOf(yield* told, 1);
    }),
  );

  test.effect("is remembered by a browser in a note that nobody else can write", () =>
    Effect.gen(function* () {
      const boss = yield* install;
      const none = yield* Arrivals.read("", Redacted.make(""));
      const note = yield* Arrivals.noted(none, boss);
      assert.deepStrictEqual(yield* readers(note), [boss.id]);
      assert.deepStrictEqual(yield* readers(Redacted.make(World.forged(Redacted.value(note)))), []);
      assert.deepStrictEqual(yield* readers(Redacted.make("no note at all")), []);
    }),
  );

  test.effect("ends when the operator says so, also for those who are signed in already", () =>
    Effect.gen(function* () {
      const boss = yield* install;
      const token = yield* begin(boss);
      const person = yield* World.ownerOf((yield* World.addCustomer()).id);
      const other = yield* begin(person);
      yield* TestClock.adjust("20 minutes");
      yield* operation(Settings.save({ staffIdleMinutes: 15 })).pipe(asAdmin(boss));
      assert.isFalse(yield* isStaff(token));
      assert.isTrue(Option.isSome(yield* Sessions.userOf(other)), "customers have a time of their own");

      const next = yield* begin(boss);
      yield* operation(Settings.save({ staffSessionHours: 1 })).pipe(asAdmin(boss));
      yield* Effect.forEach(Array.range(1, 5), () =>
        Effect.gen(function* () {
          yield* TestClock.adjust("10 minutes");
          assert.isTrue(yield* isStaff(next));
        }),
      );
      yield* TestClock.adjust("10 minutes");
      assert.isFalse(yield* isStaff(next), "even if it was used all the time");
    }),
  );

  test.effect("is possible for staff only from the networks that are named", () =>
    Effect.gen(function* () {
      const boss = yield* install;
      const customer = yield* World.addCustomer();
      const token = yield* begin(boss);
      const acting = yield* goInto(customer.id, boss.id, token, { minutes: 480 }).pipe(asAdmin(boss));
      const { key } = yield* operation(
        Staff.addKey(boss.id, { description: "Portal", permissions: ["all"], networks: [], days: null }),
      ).pipe(asAdmin(boss));
      const person = yield* World.ownerOf(customer.id);
      const own = yield* begin(person, [person.id], elsewhere);
      assert.isTrue(yield* isStaff(token, elsewhere));

      const staffNetworks = [yield* Schema.decodeEffect(Network)("198.51.100.0/24")];
      const saving = operation(Settings.save({ staffNetworks }));
      assert.strictEqual(yield* outcome(saving.pipe(asAdmin(boss, elsewhere))), "staff_networks_without_own");
      assert.strictEqual(yield* outcome(saving.pipe(asAdmin(boss))), "done");
      const signIn = (ip: string) =>
        outcome(Entrance.signIn("staff", { email: root, password }).pipe(as({ _tag: "Guest", ip })));
      const at = (ip: string) =>
        Effect.all({
          isStaff: isStaff(token, ip),
          isActing: Effect.map(Sessions.customerOf(acting, ip), Option.isSome),
          isCustomer: Effect.map(Sessions.customerOf(own, ip), Option.isSome),
          program: outcome(Staff.ofKey(key, ip)),
          signIn: signIn(ip),
        });
      assert.deepStrictEqual(yield* at(office), {
        isStaff: true,
        isActing: true,
        isCustomer: true,
        program: "done",
        signIn: "done",
      });
      assert.deepStrictEqual(yield* at(elsewhere), {
        isStaff: false,
        isActing: false,
        isCustomer: true,
        program: "network",
        signIn: "sign_in_elsewhere",
      });

      // Whoever is at the machine can take it back.
      yield* operation(Settings.save({ staffNetworks: [] })).pipe(as(system));
      assert.isTrue(yield* isStaff(token, elsewhere));
    }),
  );
});
