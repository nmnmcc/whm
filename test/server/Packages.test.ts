import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Record, Ref, Schema, Struct } from "effect";

import { Price } from "#domain/Amount";
import type { ProductId } from "#domain/Ids";
import { Measure, type PackageChoice, PackageServer } from "#domain/Packages";
import { CurrencyCode, Slug } from "#domain/Text";
import * as Comparison from "#server/Comparison";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, operation } from "#server/Operation";
import * as Packages from "#server/Packages";
import * as PanelPackages from "#server/PanelPackages";
import * as ProductGroups from "#server/ProductGroups";
import * as Products from "#server/Products";
import * as Traits from "#server/Traits";

import * as World from "../support/world.ts";

const serverOf = Database.use(({ read }) => known(read.query.servers.findFirst({ columns: { id: true } })));

const starter = {
  name: "starter",
  limits: { disk: 10_240, traffic: 102_400, websites: 1, mailboxes: 5, databases: 1 },
};
const business = {
  name: "business",
  limits: { disk: null, traffic: null, websites: null, mailboxes: null, databases: null },
};

const offered = Effect.flatMap(World.Outside, ({ packages }) => Ref.set(packages, [starter, business]));

const account: World.PanelAccount = {
  domain: "example.com",
  package: "starter",
  quantity: 1,
  options: {},
  password: "",
  isSuspended: false,
  links: [],
};

const productOf = (id: ProductId | undefined) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(id)), (told) => inquiry(Products.view(told)));

const choice = (values: Partial<PackageChoice> = {}): PackageChoice => ({
  package: "starter",
  name: "Starter",
  monthly: Price.make(500),
  annually: Price.make(5000),
  ...values,
});

layer(World.layer)("Packages", (it) => {
  it.effect("become drafts of products, set up at the servers of the same group with the prices of each cycle", () =>
    Effect.gen(function* () {
      yield* offered;
      const { id } = yield* serverOf;
      yield* operation(Writer.use((writer) => writer.update(tables.servers).set({ groupName: "Shared" })));
      const [first, second, ...others] = yield* Packages.take(id, {
        place: { _tag: "NewGroup", name: { en: "Web hosting" } },
        currency: CurrencyCode.make("JPY"),
        packages: [
          choice(),
          choice({ package: "business", name: "Business", monthly: null, annually: Price.make(15_000) }),
        ],
      });
      assert.isEmpty(others);
      const product = yield* productOf(first);
      World.isWith(product, {
        name: { en: "Starter" },
        kind: "hosting",
        status: "draft",
        requireDomain: true,
        delivery: {
          _tag: "Account",
          serverGroup: "Shared",
          plan: {
            name: "cpanel",
            settings: {
              package: "starter",
              dedicatedIp: false,
              reseller: false,
              resellerAccounts: null,
              resellerDiskGigabytes: null,
              resellerTrafficGigabytes: null,
              oversell: false,
              keepDns: false,
            },
          },
        },
      });
      const pricesOf = (view: typeof product) =>
        Array.map(view.payment._tag === "Recurring" ? view.payment.prices : [], ({ currency, cycle, price }) => [
          currency,
          cycle,
          price,
        ]);
      // 500 yen are 3.33 dollars.
      assert.sameDeepMembers(pricesOf(product), [
        ["JPY", "monthly", 500],
        ["JPY", "annually", 5000],
        ["USD", "monthly", 333],
        ["USD", "annually", 3333],
      ]);
      assert.sameDeepMembers(pricesOf(yield* productOf(second)), [
        ["JPY", "annually", 15_000],
        ["USD", "annually", 10_000],
      ]);
    }),
  );

  it.effect("say in the store how much the products of a new group have, until the panel says otherwise", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const { read } = yield* Database;
      const { id: groupId } = yield* known(
        read.query.productGroups.findFirst({ where: { slug: Slug.make("web-hosting") } }),
      );
      const { packages, traits, ...group } = yield* inquiry(ProductGroups.view(groupId));
      assert.lengthOf(Record.keys(packages), 2);
      const [first, second] = Array.map(
        yield* read.query.products.findMany({ where: { groupId }, orderBy: { position: "asc" } }),
        (product) => product.id,
      );
      assert(first !== undefined && second !== undefined);
      assert.deepStrictEqual(Array.map(traits, Struct.get("measure")), [...Measure.literals]);
      assert.deepStrictEqual(
        Array.map(traits, ({ name }) => name),
        Array.map(traits, () => ({})),
        "the usual names are not written down",
      );
      const shown = Effect.map(inquiry(Traits.ofProducts([first, second])), (all) =>
        Array.map(all, ({ had, name }) => [name.en, had[first]?.en, had[second]?.de]),
      );
      assert.deepStrictEqual(yield* shown, [
        ["Disk space", "10 GB", "Unbegrenzt"],
        ["Traffic", "100 GB", "Unbegrenzt"],
        ["Websites", "1", "Unbegrenzt"],
        ["Mailboxes", "5", "Unbegrenzt"],
        ["Databases", "1", "Unbegrenzt"],
      ]);

      // What the panel does not say any more is what staff have entered, and what it has nothing of is not there.
      const limits = { websites: 3, mailboxes: 0 };
      yield* Effect.flatMap(World.Outside, (outside) => Ref.set(outside.packages, [{ ...starter, limits }, business]));
      yield* Comparison.check(id);
      const entered = { en: "20 GB of flash storage" };
      yield* operation(
        ProductGroups.edit(groupId, {
          ...group,
          traits: Array.map(traits, (trait) => ({ ...trait, values: { [first]: entered } })),
        }),
      );
      assert.deepStrictEqual(
        Array.map(yield* shown, ([name, had]) => [name, had]),
        [
          ["Disk space", entered.en],
          ["Traffic", entered.en],
          ["Websites", "3"],
          ["Mailboxes", undefined],
          ["Databases", entered.en],
        ],
      );
    }),
  );

  it.effect("are asked for when a group compares by them and nobody knows them yet", () =>
    Effect.gen(function* () {
      const writer = Writer.use((each) => each.delete(tables.serverPackages));
      yield* operation(writer);
      const { read } = yield* Database;
      const { id: groupId } = yield* known(
        read.query.productGroups.findFirst({ where: { slug: Slug.make("web-hosting") } }),
      );
      const { packages, ...group } = yield* inquiry(ProductGroups.view(groupId));
      assert.isEmpty(Record.keys(packages));
      yield* operation(ProductGroups.edit(groupId, { ...group, traits: [] }));
      assert.notInclude(yield* World.waiting, "compare", "nobody needs them");
      yield* operation(
        ProductGroups.edit(groupId, { ...group, traits: Array.map(group.traits, (trait) => ({ ...trait, id: null })) }),
      );
      assert.include(yield* World.waiting, "compare");
    }),
  );

  it.effect("are told with their accounts and the products that are set up with them", () =>
    Effect.gen(function* () {
      yield* offered;
      const outside = yield* World.Outside;
      yield* Ref.set(outside.accounts, HashMap.make(["joshop", account], ["bo", account]));
      const { id } = yield* serverOf;
      const seen = yield* Packages.view(id);
      assert.deepStrictEqual(
        Array.map(seen._tag === "Packages" ? seen.packages : [], ({ accounts, limits, name, products }) => ({
          name,
          limits,
          accounts,
          products: Array.map(products, (product) => product.name),
        })),
        [
          { ...starter, accounts: 2, products: [{ en: "Starter" }] },
          { ...business, accounts: 0, products: [{ en: "Business" }] },
        ],
      );
    }),
  );

  it.effect("are asked for again, so that none is taken that is gone meanwhile", () =>
    Effect.gen(function* () {
      yield* offered;
      const { id } = yield* serverOf;
      const count = Database.use(({ read }) => read.$count(tables.products));
      const before = yield* count;
      const refused = yield* Effect.flip(
        Packages.take(id, {
          place: { _tag: "NewGroup", name: { en: "More" } },
          currency: World.usd,
          packages: [choice(), choice({ package: "gone", name: "Gone" })],
        }),
      );
      World.isWith(refused, { _tag: "Refused", rule: "reference_missing" });
      assert.strictEqual(yield* count, before);
    }),
  );

  it.effect("are not told by a server that does not answer, nor by a panel that has none", () =>
    Effect.gen(function* () {
      const outside = yield* World.Outside;
      const { id } = yield* serverOf;
      yield* Ref.set(outside.trouble, World.unreachable);
      World.isWith(yield* Packages.view(id), {
        _tag: "Unanswered",
        trouble: { reason: "Unreachable", detail: "No answer.", certificate: null },
      });
      yield* Ref.set(outside.trouble, undefined);
      yield* World.runningMachine;
      const { read } = yield* Database;
      const { id: other } = yield* known(read.query.servers.findFirst({ where: { module: "proxmox" } }));
      World.isWith(yield* Effect.flip(Packages.view(other)), { _tag: "Refused", rule: "module_unavailable" });
    }),
  );

  it.effect("are read again from every server of a panel, and what is known stays when one does not answer", () =>
    Effect.gen(function* () {
      const { packages, trouble } = yield* World.Outside;
      const names = Effect.map(inquiry(PanelPackages.all), (servers) => {
        assert.isTrue(Schema.is(Schema.Array(PackageServer))(servers));
        const asked = Array.filter(servers, ({ module }) => module === "cpanel");
        return Array.map(asked, (server) => Array.map(server.packages, Struct.get("name")));
      });
      yield* Ref.set(packages, [starter, business, { ...starter, name: "agency" }]);
      yield* Packages.readAgain("cpanel");
      assert.deepStrictEqual(yield* names, [["agency", "business", "starter"]]);

      yield* Ref.set(trouble, new ModuleError({ reason: "Unreachable", detail: "No route to host" }));
      const failure = yield* Effect.flip(Packages.readAgain("cpanel"));
      World.isWith(failure, { _tag: "ModuleError", reason: "Unreachable" });
      assert.match(failure._tag === "ModuleError" ? failure.detail : "", /^.+: No route to host$/u);
      assert.deepStrictEqual(yield* names, [["agency", "business", "starter"]]);
    }),
  );
});
