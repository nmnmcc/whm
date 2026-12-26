import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Struct } from "effect";

import type { CustomerId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { mostWatched } from "#domain/Whois";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Erasure from "#server/Erasure";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as WatchedNames from "#server/WatchedNames";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const wanted = HostName.make("ada.com");
const other = HostName.make("grace.com");

/** Somebody has the names at another registrar, or nobody any more. */
const setTaken = (names: ReadonlyArray<HostName>) =>
  World.Outside.use(({ domains }) =>
    Ref.set(domains, HashMap.fromIterable(Array.map(names, (name) => [name, World.registered()] as const))),
  );

const watch = (customerId: CustomerId, name: HostName) => World.onAccount(customerId, WatchedNames.watch(name));
const namesOf = (customerId: CustomerId) =>
  Effect.map(inquiry(ofAccount(customerId)(WatchedNames.view)), Array.map(Struct.get("name")));

/** To whom a mail went about a free name, and about which. */
const told = World.Outside.use(({ mails }) =>
  Effect.map(
    Ref.get(mails),
    Array.flatMap((mail) => (mail._tag === "DomainFree" ? [mail.name] : [])),
  ),
);

const aDay = Effect.andThen(World.dailyWork, World.work);

layer(World.layer, { buildPerTest: true })("A name that somebody else has", (test) => {
  test.effect("is asked about each day until it is free, and is told of once to each who wants it", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: grace } = yield* World.addCustomer("Grace Hopper");
      yield* setTaken([wanted, other]);
      yield* watch(ada, other);
      yield* watch(ada, wanted);
      yield* watch(ada, wanted);
      yield* watch(grace, wanted);
      assert.deepStrictEqual(yield* namesOf(ada), [wanted, other]);
      yield* aDay;
      assert.deepStrictEqual(yield* told, []);
      assert.deepStrictEqual(yield* namesOf(ada), [wanted, other]);

      yield* setTaken([other]);
      yield* World.setDay("2025-01-16");
      yield* aDay;
      assert.deepStrictEqual(yield* told, [wanted, wanted]);
      assert.deepStrictEqual([yield* namesOf(ada), yield* namesOf(grace)], [[other], []]);
      yield* World.setDay("2025-01-17");
      yield* aDay;
      assert.lengthOf(yield* told, 2);
      assert.deepStrictEqual(yield* World.failures, []);

      const { read } = yield* Database;
      const entries = yield* read.query.activities.findMany({
        where: { customerId: grace },
        orderBy: { id: "desc" },
        limit: 2,
      });
      assert.deepStrictEqual(
        Array.map(entries, ({ activity }) => activity._tag),
        ["WatchedNameFree", "NameWatched"],
      );
    }),
  );

  test.effect("can be left alone again, and is that of nobody else", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: grace } = yield* World.addCustomer("Grace Hopper");
      yield* watch(ada, wanted);
      assert.strictEqual(yield* answerOf(World.onAccount(grace, WatchedNames.forget(wanted))), "NotFound");
      yield* World.onAccount(ada, WatchedNames.forget(wanted));
      yield* aDay;
      assert.deepStrictEqual(yield* told, []);
    }),
  );

  test.effect("is watched only where its extension is on sale, and as long as that is so", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const elsewhere = HostName.make("ada.net");
      assert.strictEqual(yield* answerOf(watch(id, elsewhere)), "NotFound");
      yield* operation(World.addExtension(".net", { registrar: "namesilo" }));
      yield* watch(id, elsewhere);
      yield* operation(Writer.use((writer) => writer.delete(tables.tldPrices)));
      yield* operation(Writer.use((writer) => writer.delete(tables.tlds)));
      assert.deepStrictEqual(yield* namesOf(id), []);
    }),
  );

  test.effect("is mailed to nobody who has not shown that their address is theirs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Mallory", { isProven: false });
      const themselves = Effect.provideService(Actor, {
        ...(yield* World.ownerOf(id)),
        contactId: null,
        ip: "192.0.2.1",
      });
      assert.strictEqual(yield* answerOf(themselves(watch(id, wanted))), "email_not_verified");
      assert.deepStrictEqual(yield* namesOf(id), []);
    }),
  );

  test.effect("is one of not too many, and waits while an account is closed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* Effect.forEach(Array.range(1, mostWatched), (n) => watch(id, HostName.make(`name${n}.com`)), {
        discard: true,
      });
      assert.strictEqual(yield* answerOf(watch(id, wanted)), "watched_too_many");
      yield* World.onAccount(id, Erasure.close({ ...Erasure.wished, isMailed: false }));
      yield* aDay;
      assert.deepStrictEqual(yield* told, []);
      const { read } = yield* Database;
      assert.lengthOf(yield* read.query.watchedNames.findMany(), mostWatched);
    }),
  );
});
