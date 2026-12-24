import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Schema, Stream, String, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { OwnProduct, OwnProductFilter, type OwnProductSelection, OwnProductSummary } from "#domain/OwnProducts";
import { size } from "#domain/Page";
import { HostName } from "#domain/Text";
import { ContactPermission } from "#domain/Vocabulary";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnProducts from "#server/OwnProducts";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const listOf = (
  id: CustomerId,
  filter: OwnProductFilter = {},
  permissions: ReadonlyArray<ContactPermission> = ContactPermission.literals,
) =>
  inquiry(ofAccount(id)(OwnProducts.list(World.contactOf(id, permissions), filter))).pipe(
    Effect.tap(({ entries }) => Schema.decodeEffect(Schema.toType(Schema.Array(OwnProduct)), exact)(entries)),
  );

const nameOf = (entry: OwnProduct): string => {
  if (entry._tag === "Domain") return entry.name;
  const plan = entry.product.en ?? "";
  return entry.domain === null ? plan : `${plan} ${entry.domain}`;
};

const names = (...asked: Parameters<typeof listOf>) =>
  Effect.map(listOf(...asked), ({ entries }) => Array.map(entries, nameOf));

const summaryOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(OwnProducts.summary(World.contactOf(id, ContactPermission.literals)))).pipe(
    Effect.tap(Schema.decodeEffect(Schema.toType(OwnProductSummary), exact)),
  );

const fileOf = (id: CustomerId, selection: OwnProductSelection = {}) =>
  Effect.gen(function* () {
    const { content } = yield* inquiry(
      ofAccount(id)(OwnProducts.file(World.contactOf(id, ContactPermission.literals), selection)),
    );
    return Array.map(
      String.split("\r\n")(String.trim(yield* Stream.mkString(Stream.decodeText(content)))),
      String.split(","),
    );
  });

const changeService = (id: ServiceId, values: Partial<typeof tables.services.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.services).set(values).where(eq(tables.services.id, id))));

const changeDomain = (id: DomainId, values: Partial<typeof tables.domains.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.domains).set(values).where(eq(tables.domains.id, id))));

/** A customer with a domain, a website, a server, and a move that was paid for once. */
const start = Effect.gen(function* () {
  const { customer, domain } = yield* World.holding();
  const { id } = customer;
  const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { name: { en: "Starter" } } });
  const website = yield* World.running(id, plan);
  const machine = yield* World.addProduct({
    prices: { monthly: 2000 },
    values: { name: { en: "Machine", de: "Rechner" }, kind: "server" },
  });
  const server = yield* World.running(id, machine);
  // User names end at random, and so with any text that somebody may look for.
  yield* changeService(website.id, { username: "website" });
  yield* changeService(server.id, { domain: null, username: "machine" });
  const move = yield* World.addProduct({
    prices: { onetime: 4900 },
    values: { name: { en: "Move" }, kind: "other", payType: "onetime" },
  });
  const moved = yield* World.running(id, move, {
    products: [{ ...World.cartProduct(move), cycle: "onetime" }],
  });
  yield* changeService(moved.id, { domain: null, username: "move" });
  return { id, domain, website, server, moved, plan };
});

layer(World.layer, { buildPerTest: true })("All that a customer has", (test) => {
  test.effect("is one list, in which what goes on stands before what has ended", () =>
    Effect.gen(function* () {
      const { id, moved } = yield* start;
      assert.deepStrictEqual(yield* names(id), ["Move", "Machine", "Starter example.com", "example.com"]);

      yield* changeService(moved.id, { status: "terminated", terminatedOn: CalendarDate.make("2025-01-20") });
      const { entries } = yield* listOf(id);
      assert.deepStrictEqual(Array.map(entries, nameOf), ["Machine", "Starter example.com", "example.com", "Move"]);
      World.isWith(entries[3], { endedOn: "2025-01-20", paidOnce: World.dollars(4900), prices: [], nextDue: null });
      World.isWith(entries[0], { endedOn: null, paidOnce: null, isWebsite: false });
      World.isWith(entries[2], { _tag: "Domain", extension: ".com", endedOn: null });
    }),
  );

  test.effect("is counted by its parts, of which what has ended is one", () =>
    Effect.gen(function* () {
      const { id, moved, plan } = yield* start;
      const { extensions, products, ...counts } = yield* summaryOf(id);
      assert.deepStrictEqual(counts, {
        all: 4,
        parts: { website: 1, domain: 1, service: 2, ended: 0 },
        statuses: ["active"],
      });
      assert.deepStrictEqual(extensions, [".com"]);
      assert.deepStrictEqual(
        Array.map(products, ({ name }) => name.en),
        ["Move", "Machine", "Starter"],
      );

      yield* changeService(moved.id, { status: "terminated" });
      const later = yield* summaryOf(id);
      assert.deepStrictEqual(later.parts, { website: 1, domain: 1, service: 1, ended: 1 });
      assert.deepStrictEqual(later.statuses, ["active", "terminated"]);

      assert.deepStrictEqual(yield* names(id, { part: "ended" }), ["Move"]);
      assert.deepStrictEqual(yield* names(id, { part: "service" }), ["Machine"]);
      assert.deepStrictEqual(yield* names(id, { part: "website" }), ["Starter example.com"]);
      assert.deepStrictEqual(yield* names(id, { plan }), ["Starter example.com"]);
      assert.deepStrictEqual(yield* names(id, { status: "terminated" }), ["Move"]);
    }),
  );

  test.effect("is found by the name of a domain, and by that of a product in any language", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      assert.deepStrictEqual(yield* names(id, { search: "EXAMPLE" }), ["Starter example.com", "example.com"]);
      assert.deepStrictEqual(yield* names(id, { search: "rechner" }), ["Machine"]);
      assert.deepStrictEqual(yield* names(id, { search: "starter" }), ["Starter example.com"]);
      assert.deepStrictEqual(yield* names(id, { search: "nothing like it" }), []);
      // How a text is kept says nothing of what is in it.
      assert.deepStrictEqual(yield* names(id, { search: "en" }), []);
    }),
  );

  test.effect("is narrowed down by the ending of domains as an address has it", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      const filter = yield* Schema.decodeEffect(OwnProductFilter)({ plan: ".com" });
      assert.deepStrictEqual(yield* names(id, filter), ["example.com"]);
    }),
  );

  test.effect("says how each is renewed, except what is not due any more", () =>
    Effect.gen(function* () {
      const { domain, id, website } = yield* start;
      assert.deepStrictEqual(yield* names(id, { renewal: "manual" }), []);
      assert.deepStrictEqual(yield* names(id, { renewal: "automatic" }), [
        "Machine",
        "Starter example.com",
        "example.com",
      ]);
      yield* World.onAccount(
        id,
        Services.requestCancellation(website.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      yield* changeDomain(domain.id, { autoRenew: false });
      assert.deepStrictEqual(yield* names(id, { renewal: "manual" }), ["Starter example.com", "example.com"]);
      // The services are paid for until 15 February, and the domain for a year.
      assert.deepStrictEqual(yield* names(id, { renewal: "soon" }), []);
      yield* World.setDay("2025-01-16");
      assert.deepStrictEqual(yield* names(id, { renewal: "soon" }), ["Machine", "Starter example.com"]);
    }),
  );

  test.effect("shows nobody what they may not see", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      assert.deepStrictEqual(yield* names(id, {}, ["domains"]), ["example.com"]);
      assert.deepStrictEqual(yield* names(id, {}, ["services"]), ["Move", "Machine", "Starter example.com"]);
      assert.deepStrictEqual(yield* names(id, {}, ["billing"]), []);
      const { id: other } = yield* World.addCustomer();
      assert.deepStrictEqual(yield* names(other), []);
    }),
  );

  test.effect("comes in parts, each of which begins after the one before", () =>
    Effect.gen(function* () {
      const { domain, id } = yield* start;
      const { read } = yield* Database;
      const one = yield* known(read.query.domains.findFirst({ where: { id: domain.id } }));
      const others = Array.makeBy(size, (index) => ({
        ...Struct.omit(one, ["id", "extension"]),
        name: HostName.make(`name${index}.com`),
      }));
      yield* operation(Writer.use((writer) => writer.insert(tables.domains).values(others)));
      const first = yield* listOf(id);
      assert.strictEqual(first.entries.length, size);
      assert.isFalse(first.isLast);
      const last = yield* Effect.fromNullishOr(first.entries.at(-1));
      const second = yield* listOf(id, { before: last.id });
      assert.isTrue(second.isLast);
      assert.strictEqual(second.entries.length, 4);
      assert.strictEqual(
        Array.dedupe(Array.map([...first.entries, ...second.entries], Struct.get("id"))).length,
        size + 4,
      );
      // The file has all of it at once, below its head.
      assert.strictEqual((yield* fileOf(id)).length, size + 5);
    }),
  );

  test.effect("is a file for a spreadsheet as well, narrowed down as the list is", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      const [head, ...rows] = yield* fileOf(id, { part: "service" });
      assert.strictEqual(head?.length, 10);
      assert.deepStrictEqual(
        Array.map(rows, (row) => [row[1], row.at(-1)]),
        [
          ["Move", "49.00"],
          ["Machine", "20.00"],
        ],
      );
    }),
  );
});
