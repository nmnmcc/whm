/** What servers and registrars have and no record here knows, and what staff enter of it. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Option, Ref, Result } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { Email, HostName } from "#domain/Text";
import type { Entries, Entry, Unentered } from "#domain/Unentered";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { known, operation } from "#server/Operation";
import * as Things from "#server/Unentered";

import * as World from "../support/world.ts";

/** Puts an account on the panel that nobody here asked for. */
const putAccount = (username: string, account: Partial<World.PanelAccount> = {}) =>
  Effect.flatMap(World.Outside, ({ accounts }) =>
    Ref.update(
      accounts,
      HashMap.set(username, {
        domain: `${username}.example`,
        package: "gold",
        quantity: 1,
        options: {},
        password: "",
        isSuspended: false,
        links: [],
        ...account,
      }),
    ),
  );

/** Puts a domain into the account of the operator at the registrar. */
const putDomain = (name: string, values: Partial<ReturnType<typeof World.registered>> = {}) =>
  Effect.flatMap(World.Outside, ({ domains }) =>
    Ref.update(domains, HashMap.set(HostName.make(name), World.registered(values))),
  );

const serverOf = Database.use(({ read }) => known(read.query.servers.findFirst({ columns: { id: true } })));

/** All registrars of the tests have the same domains, so that only one of them is looked at. */
const atOne = (found: ReadonlyArray<Unentered>) =>
  Array.filter(found, (one) => one._tag === "Account" || one.registrar === "namesilo");
const view = Effect.map(Things.view, (all) => ({ ...all, found: atOne(all.found), hidden: atOne(all.hidden) }));

const namesOf = (found: ReadonlyArray<Unentered>) =>
  Array.map(found, (one) => (one._tag === "Account" ? one.account.username : one.name));

const enter = (entries: Array.NonEmptyReadonlyArray<Entry>, options: Partial<Omit<Entries, "entries">> = {}) =>
  Things.enter({ entries, isAligned: false, isMailed: false, hidden: [], ...options });

/** An account and a domain that nobody knows, a customer, and a product with the plan of the account. */
const setUp = Effect.gen(function* () {
  yield* putAccount("choir");
  yield* putDomain("choir.com", { expiresOn: CalendarDate.make("2025-08-19") });
  const { id: customerId } = yield* World.addCustomer("Chorverein Harmonie", {
    email: Email.make("info@choir.example"),
  });
  const productId = yield* World.addProduct({ prices: { monthly: 900, annually: 9000 }, package: "gold" });
  const { id: serverId } = yield* serverOf;
  return { customerId, productId, serverId };
});

const accountIn = (found: ReadonlyArray<Unentered>, username: string) =>
  Option.getOrThrow(
    Array.findFirst(found, (one) =>
      one._tag === "Account" && one.account.username === username ? Option.some(one) : Option.none(),
    ),
  );

layer(World.layer, { buildPerTest: true })("What only servers and registrars know", (test) => {
  test.effect("is told of all of them at once, with the product that has the plan", () =>
    Effect.gen(function* () {
      const { productId } = yield* setUp;
      const { found, hidden, silent } = yield* view;
      assert.sameMembers(namesOf(found), ["choir", "choir.com"]);
      assert.strictEqual(accountIn(found, "choir").productId, productId);
      World.isWith(Array.findFirst(found, ({ _tag }) => _tag === "Domain").pipe(Option.getOrUndefined), {
        registrar: "namesilo",
        expiresOn: "2025-08-19",
        isLocked: true,
      });
      assert.isEmpty(hidden);
      assert.isEmpty(silent);
    }),
  );

  test.effect("names who does not answer, and tells of the others", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* setUp;
      yield* Ref.set(trouble, World.unreachable);
      const { found, silent } = yield* view;
      assert.sameMembers(
        Array.map(silent, ({ source }) => source._tag),
        ["Server"],
      );
      assert.deepStrictEqual(namesOf(found), ["choir.com"]);
    }),
  );

  test.effect("is entered with a customer, a product, a day and a price, and is known from then on", () =>
    Effect.gen(function* () {
      const { customerId, productId, serverId } = yield* setUp;
      const { account } = accountIn((yield* view).found, "choir");
      const day = CalendarDate.make("2025-02-01");
      const outcome = yield* enter([
        {
          _tag: "Account",
          serverId,
          account: account.id,
          customerId,
          productId,
          cycle: "monthly",
          nextDue: day,
          price: Amount.Price.make(500),
        },
        {
          _tag: "Domain",
          registrar: "namesilo",
          name: HostName.make("choir.com"),
          customerId,
          nextDue: null,
          price: Amount.Price.make(1200),
        },
        { _tag: "Other", customerId, productId, cycle: "annually", nextDue: null, price: null, domain: null },
      ]);
      assert.deepStrictEqual(outcome, { entered: 3, left: [] });
      const { read } = yield* Database;
      const services = yield* read.query.services.findMany({ where: { customerId }, orderBy: { id: "asc" } });
      World.isWith(services[0], { username: "choir", nextDue: day, status: "active", serverId });
      assert.strictEqual(services[0]?.recurringAmount, 500);
      World.isWith(services[1], { serverId: null, nextDue: "2026-01-15" });
      assert.strictEqual(services[1]?.recurringAmount, 9000);
      const domain = yield* known(read.query.domains.findFirst({ where: { customerId } }));
      World.isWith(domain, { name: "choir.com", nextDue: "2025-08-19", expiresOn: "2025-08-19", status: "active" });
      assert.strictEqual(domain.registrant.email, World.registrant.email);
      assert.isEmpty((yield* view).found);
      // Nothing is invoiced by it, and nobody gets a mail unless staff want that.
      assert.isEmpty(yield* read.query.invoices.findMany());
      assert.strictEqual(yield* World.mailsOf("ServiceWelcome"), 0);
    }),
  );

  test.effect("stays as it is where something is wrong, without keeping the others from it", () =>
    Effect.gen(function* () {
      const { customerId, productId, serverId } = yield* setUp;
      const { id: closed } = yield* World.addCustomer("Gone", { status: "closed" });
      yield* putAccount("other");
      const { found } = yield* view;
      const common = { _tag: "Account", serverId, productId, cycle: "monthly", nextDue: null, price: null } as const;
      const { entered, left } = yield* enter(
        [
          { ...common, account: "nobody", customerId },
          { ...common, account: accountIn(found, "other").account.id, customerId: closed },
          { ...common, account: accountIn(found, "choir").account.id, customerId },
          {
            _tag: "Domain",
            registrar: "namesilo",
            name: HostName.make("nobody.com"),
            customerId,
            nextDue: null,
            price: null,
          },
        ],
        { isMailed: true },
      );
      assert.strictEqual(entered, 1);
      assert.deepStrictEqual(
        Array.map(left, ({ entry, rule }) => [entry, rule]),
        [
          [0, "reference_missing"],
          [1, "account_closed"],
          [3, "module_refused"],
        ],
      );
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("ServiceWelcome"), 1);
    }),
  );

  test.effect("can be hidden as nobody's, and shown again", () =>
    Effect.gen(function* () {
      const { serverId } = yield* setUp;
      const { id } = accountIn((yield* view).found, "choir").account;
      const things = [
        { _tag: "Account", serverId, account: id },
        { _tag: "Domain", registrar: "namesilo", name: HostName.make("choir.com") },
      ] as const;
      yield* operation(Things.hide({ things, isHidden: true }));
      yield* operation(Things.hide({ things, isHidden: true }));
      const aside = yield* view;
      assert.isEmpty(aside.found);
      assert.sameMembers(namesOf(aside.hidden), ["choir", "choir.com"]);
      yield* operation(Things.hide({ things: [things[0]], isHidden: false }));
      assert.deepStrictEqual(namesOf((yield* view).found), ["choir"]);
      const { read } = yield* Database;
      const logged = yield* read.query.activities.findMany({ orderBy: { id: "asc" } });
      assert.deepStrictEqual(
        Array.filterMap(logged, ({ activity }) =>
          activity._tag === "UnenteredHidden" || activity._tag === "UnenteredShown"
            ? Result.succeed(activity._tag)
            : Result.failVoid,
        ),
        ["UnenteredHidden", "UnenteredShown"],
      );
    }),
  );

  test.effect("is no domain that a customer has here, but one that had gone is there again", () =>
    Effect.gen(function* () {
      const { customerId } = yield* setUp;
      const name = HostName.make("choir.com");
      yield* enter([
        { _tag: "Domain", registrar: "namesilo", name, customerId, nextDue: null, price: Amount.Price.make(1200) },
      ]);
      assert.deepStrictEqual(namesOf((yield* view).found), ["choir"]);
      yield* operation(Writer.use((writer) => writer.update(tables.domains).set({ status: "transferred_away" })));
      assert.sameMembers(namesOf((yield* view).found), ["choir", "choir.com"]);
    }),
  );
});
