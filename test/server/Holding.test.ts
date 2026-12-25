import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { text, uuid } from "drizzle-orm/pg-core";
import { Array, Context, Effect, Layer, Queue, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { CustomerId } from "#domain/Ids";
import type * as Activity from "#plugin/Activity";
import * as Failure from "#plugin/Failure";
import * as Plugin from "#plugin/Plugin";
import * as Tables from "#plugin/Tables";
import * as Erasure from "#server/Erasure";
import * as Finality from "#server/Finality";
import * as Merging from "#server/Merging";
import * as Modules from "#server/Modules";
import { operation } from "#server/Operation";

import * as World from "../support/world.ts";

/** What the plugin "notes" hears of. */
class Heard extends Context.Service<Heard, Queue.Queue<Activity.Heard>>()("wsctl/test/Heard") {}

/** What it keeps of accounts, without a column that refers to them. */
const notes = Tables.schema("notes").table("notes", {
  customer: uuid().$type<CustomerId>().notNull(),
  text: text().notNull(),
});

const plugin = (heard: Heard["Service"]) =>
  Plugin.make({
    name: "notes",
    texts: { en: { about: "Keeps notes about customers." } },
    provides: {},
    listens: {
      CustomerErased: (entry) => Queue.offer(heard, entry),
      CustomersMerged: (entry) => Queue.offer(heard, entry),
    },
    holds: {
      erase: (customer) => Tables.Writer.use((writer) => writer.delete(notes).where(eq(notes.customer, customer))),
      merge: (merged, remaining) =>
        Tables.Writer.use((writer) =>
          writer.update(notes).set({ customer: remaining }).where(eq(notes.customer, merged)),
        ),
    },
  });

/** Comes after the other one, and keeps those who are on its list. */
const refusing = Plugin.make({
  name: "refusing",
  texts: { en: { about: "Lets nobody go who still has a bicycle." } },
  provides: {},
  holds: {
    erase: (customer) =>
      Effect.gen(function* () {
        const { read } = yield* Tables.Database;
        const { name } = yield* Effect.orDie(
          Effect.flatMap(
            read.query.customers.findFirst({ where: { id: customer }, columns: { name: true } }),
            Effect.fromNullishOr,
          ),
        );
        yield* name === "Ada Lovelace" ? Failure.refused("Ada Lovelace still has bicycle 7.") : Effect.void;
      }),
    merge: () => Effect.void,
  },
});

const world = World.layer.pipe(
  Layer.provide(
    Layer.effect(
      World.Others,
      Effect.map(Heard, (heard) => [plugin(heard), refusing]),
    ),
  ),
  Layer.provideMerge(Layer.effect(Heard, Queue.unbounded<Activity.Heard>())),
);

/** Whom the notes are about. */
const noted = Tables.Database.use(({ read }) => read.select({ of: notes.customer }).from(notes)).pipe(
  Effect.map(Array.map(Struct.get("of"))),
);

/** Two accounts with a note about each. */
const furnish = Effect.fnUntraced(function* (name: string) {
  const client = yield* SqlClient.SqlClient;
  yield* client`create schema notes`;
  yield* client`create table notes.notes (customer uuid not null, text text not null)`;
  const { id } = yield* World.addCustomer(name);
  const { id: other } = yield* World.addCustomer("Grace Hopper");
  yield* operation(
    Tables.Writer.use((writer) =>
      writer.insert(notes).values([
        { customer: id, text: "Pays late." },
        { customer: other, text: "Pays early." },
      ]),
    ),
  );
  return { id, other };
});

layer(world, { buildPerTest: true })("What plugins keep of customers", (test) => {
  test.effect("is joined and forgotten with the accounts, of which they hear afterwards", () =>
    Effect.gen(function* () {
      const { id, other } = yield* furnish("Zenobia Quill");
      yield* operation(Merging.merge(id, other));
      yield* World.onAccount(other, Finality.finish());
      assert.deepStrictEqual(yield* noted, [other, other]);
      yield* World.onAccount(other, Erasure.erase(true));
      assert.deepStrictEqual(yield* noted, []);

      const heard = yield* Heard;
      assert.strictEqual(yield* Queue.size(heard), 0);
      yield* World.work;
      const told = Array.map(yield* Queue.takeAll(heard), ({ activity, customerId }) => [activity._tag, customerId]);
      assert.deepStrictEqual(told, [["CustomerErased", other]]);
    }),
  );

  test.effect("keeps an account if one of them refuses, and then none has forgotten anything", () =>
    Effect.gen(function* () {
      const { id, other } = yield* furnish("Ada Lovelace");
      const refusal = yield* Effect.flip(World.onAccount(id, Erasure.erase(true)));
      World.isWith(refusal, { rule: "plugin_refused", detail: "refusing: Ada Lovelace still has bicycle 7." });
      assert.sameMembers(yield* noted, [id, other]);
      const customer = yield* Tables.Database.use(({ read }) =>
        read.query.customers.findFirst({ where: { id }, columns: { name: true, status: true } }),
      );
      assert.deepStrictEqual(customer, { name: "Ada Lovelace", status: "active" });
    }),
  );

  test.effect("is forgotten also while the plugin is switched off", () =>
    Effect.gen(function* () {
      const { id, other } = yield* furnish("Zenobia Quill");
      yield* Modules.switchPlugin("notes", false);
      yield* World.onAccount(id, Erasure.erase(true));
      assert.deepStrictEqual(yield* noted, [other]);
    }),
  );
});
