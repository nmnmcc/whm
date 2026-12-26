import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, HashMap, Option, Redacted, Ref, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { Consequence } from "#domain/Consequences";
import { Rate } from "#domain/Rate";
import { CurrencyCode, HostName } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import { servers, services } from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Holdings from "#server/Holdings";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import { Vault } from "#server/security/Vault";
import * as Services from "#server/Services";
import * as TicketBills from "#server/TicketBills";
import * as Transitions from "#server/Transitions";
import * as Upgrades from "#server/Upgrades";

import { addAdmin, addDepartment, answerOf, asAdmin, open, staffView, view } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

/** A customer whose plan runs with an add-on, and whose domain is registered. */
const furnished = Effect.gen(function* () {
  const { id } = yield* World.addCustomer("Ada");
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const backup = yield* World.addAddon(plan, 200, 0);
  const service = yield* World.running(id, plan, {
    products: [{ ...World.cartProduct(plan), addons: [{ productId: backup, quantity: 1 }] }],
    domains: [World.cartDomain("ada.com")],
  });
  const addon = yield* known(
    Database.use(({ read }) => read.query.services.findFirst({ where: { parentId: service.id } })),
  );
  return { id, plan, service, addon, domain: yield* World.onlyDomain };
});

layer(World.layer, { buildPerTest: true })("What another customer takes over", (test) => {
  test.effect("takes its add-ons and its paid time along, and leaves the paid invoices", () =>
    Effect.gen(function* () {
      const { addon, id, service } = yield* furnished;
      const agencies = yield* World.addGroup("Agencies", { discount: Rate.make(10_000) });
      const bob = yield* World.addCustomer("Bob", { groupId: agencies.id });
      yield* World.liveThrough("2025-02-10");
      const [renewal, ...others] = yield* World.unpaid(id);
      assert.lengthOf(others, 0);
      assert.strictEqual(renewal?.total, 1200);

      yield* World.handOver(bob.id, { services: [service.id] });
      assert.lengthOf(yield* World.unpaid(id), 0);
      const lost = yield* Effect.flip(inquiry(ofAccount(id)(Services.view(service.id))));
      World.isWith(lost, { _tag: "NotFound" });
      const seen = yield* inquiry(ofAccount(bob.id)(Services.view(service.id)));
      assert.deepStrictEqual(Array.map(seen.addons, Struct.get("id")), [addon.id]);
      assert.strictEqual(seen.order, null);
      assert.strictEqual(seen.nextDue, "2025-02-15");

      // What was billed already is billed to the new customer at once, and not again.
      yield* World.liveThrough("2025-02-11");
      assert.lengthOf(yield* World.unpaid(id), 0);
      const [next, ...again] = yield* World.unpaid(bob.id);
      assert.lengthOf(again, 0);
      // The discount is the one of whoever pays now.
      assert.strictEqual(next?.total, 1080);
      yield* World.pay(yield* known(Effect.succeed(next)), "bob");
      assert.strictEqual((yield* World.serviceNow(service.id)).nextDue, "2025-03-15");
      assert.strictEqual((yield* World.serviceNow(addon.id)).nextDue, "2025-03-15");
    }),
  );

  test.effect("is the domain too, with who holds it", () =>
    Effect.gen(function* () {
      const { domain, id } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      yield* World.liveThrough("2026-01-10");
      assert.isNotEmpty(yield* World.unpaid(id));
      yield* World.handOver(bob.id, { domains: [domain.id] });
      const seen = yield* inquiry(ofAccount(bob.id)(Domains.view(domain.id)));
      assert.deepStrictEqual(seen.registrant, domain.registrant);
      assert.strictEqual(seen.order, null);
      const billed = Array.flatMap(yield* World.unpaid(bob.id), Struct.get("items"));
      assert.deepStrictEqual(Array.map(billed, Struct.get("domainId")), [domain.id]);
    }),
  );

  test.effect("does not tell the new customer what the old one was billed", () =>
    Effect.gen(function* () {
      const { id, plan, service } = yield* furnished;
      const bigger = yield* World.addProduct({ prices: { monthly: 3000 } });
      yield* World.makeExchangeable(plan, bigger);
      const change = { productId: bigger, cycle: "monthly" as const, quantity: 1, choices: [] };
      yield* World.onAccount(id, Upgrades.order(service.id, change));
      yield* Effect.forEach(yield* World.unpaid(id), (invoice) => World.pay(invoice, invoice.id));
      yield* World.work;
      const bob = yield* World.addCustomer("Bob");
      yield* World.handOver(bob.id, { services: [service.id] });
      assert.deepStrictEqual((yield* inquiry(ofAccount(bob.id)(Orders.list({})))).entries, []);
      // Whoever had it still sees what they paid for, and nothing of what it is now.
      const { entries } = yield* inquiry(ofAccount(id)(Orders.list({})));
      const named = Array.flatMap(entries, ({ about, contents }) => [...about.first, ...contents.first]);
      assert.notIncludeMembers(Array.map(named, Struct.get("_tag")), ["Service", "Change"]);
      const [forStaff] = (yield* inquiry(Transitions.list({ serviceId: service.id }))).entries;
      assert(forStaff !== undefined);
      World.isWith(forStaff, { due: null, customer: { id: bob.id, name: "Bob", group: null } });
      assert.isNotNull((yield* inquiry(Transitions.view(forStaff.id))).invoice);
    }),
  );

  test.effect("is only what runs and is paid for, and goes only to whom it can go", () =>
    Effect.gen(function* () {
      const { addon, domain, id, plan, service } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      const yen = yield* World.addCustomer("Yuki", { currency: CurrencyCode.make("JPY") });
      const gone = yield* World.addCustomer("Gone", { status: "closed" });
      yield* refusal(World.handOver(bob.id, { services: [addon.id] }), "handover_addon");
      yield* refusal(World.handOver(id, { services: [service.id] }), "handover_to_owner");
      yield* refusal(World.handOver(yen.id, { services: [service.id] }), "handover_other_currency");
      yield* refusal(World.handOver(yen.id, { domains: [domain.id] }), "handover_other_currency");
      yield* refusal(World.handOver(gone.id, { services: [service.id] }), "account_closed");

      const another = yield* World.addAddon(plan, 100, 0);
      yield* World.order(id, { products: [{ ...World.cartProduct(another), parentId: service.id }] });
      yield* refusal(World.handOver(bob.id, { services: [service.id] }), "first_invoice_unpaid");
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, id);
    }),
  );

  test.effect("can be two things that change places at the same time", () =>
    Effect.gen(function* () {
      const { domain, id, plan } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      const own = yield* World.running(bob.id, plan);
      const both = yield* Effect.all(
        [
          Effect.exit(World.handOver(bob.id, { domains: [domain.id] })),
          Effect.exit(World.handOver(id, { services: [own.id] })),
        ],
        { concurrency: "unbounded" },
      );
      assert.isTrue(Array.every(both, Exit.isSuccess));
      assert.strictEqual((yield* World.serviceNow(own.id)).customerId, id);
      assert.strictEqual((yield* World.domainNow(domain.id)).customerId, bob.id);
    }),
  );

  test.effect("is billed on its day if nothing was billed yet, and only that", () =>
    Effect.gen(function* () {
      const { plan, service } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      yield* World.running(bob.id, plan);
      yield* World.setDay("2025-02-01");
      yield* World.handOver(bob.id, { services: [service.id] });
      const [taken, ...others] = yield* World.unpaid(bob.id);
      assert.lengthOf(others, 0);
      assert.isTrue(Array.every(taken?.items ?? [], ({ periodStart }) => periodStart === "2025-02-15"));
      assert.strictEqual(taken?.total, 1200);
    }),
  );

  test.effect("is all that was chosen, or nothing of it", () =>
    Effect.gen(function* () {
      const { domain, id, service } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      const eve = yield* World.addCustomer("Eve");
      const { id: hers } = yield* World.running(eve.id, yield* World.addProduct({ prices: { monthly: 500 } }));
      assert.strictEqual(yield* answerOf(World.handOver(bob.id, { services: [service.id, hers] })), "NotFound");
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, id);
      yield* World.handOver(bob.id, { services: [service.id], domains: [domain.id] });
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, bob.id);
      assert.strictEqual((yield* World.domainNow(domain.id)).customerId, bob.id);
    }),
  );

  test.effect("is no service of a panel where that would let them into everything the old customer has there", () =>
    Effect.gen(function* () {
      const machine = yield* World.runningMachine;
      const bob = yield* World.addCustomer("Bob");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 }, values: { module: "enhance" } });
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const secret = yield* Vault.use((vault) => vault.seal("server", Redacted.make("token")));
          const hostname = HostName.make("enhance.example.net");
          const { id: serverId } = yield* known(
            first(
              writer
                .insert(servers)
                .values({ name: "Websites", module: "enhance", hostname, username: "org", secret, nameservers: [] })
                .returning({ id: servers.id }),
            ),
          );
          yield* writer.update(services).set({ productId, serverId }).where(eq(services.id, machine.id));
        }),
      );
      yield* refusal(World.handOver(bob.id, { services: [machine.id] }), "handover_one_user");
    }),
  );

  test.effect("gets a new password from its panel if that is wanted", () =>
    Effect.gen(function* () {
      const machine = yield* World.runningMachine;
      const bob = yield* World.addCustomer("Bob");
      const recorded = Effect.flatMap(World.serviceNow(machine.id), ({ password }) =>
        Effect.flatMap(Effect.fromNullishOr(password), (sealed) =>
          Effect.map(
            Vault.use((vault) => vault.open("service", sealed)),
            Redacted.value,
          ),
        ),
      );
      const before = yield* recorded;
      yield* World.handOver(bob.id, { services: [machine.id] });
      yield* World.work;
      assert.strictEqual(yield* recorded, before);
      const carol = yield* World.addCustomer("Carol");
      yield* World.handOver(carol.id, { services: [machine.id], isRekeyed: true });
      yield* World.work;
      const { username } = yield* World.serviceNow(machine.id);
      const { accounts } = yield* World.Outside;
      const there = Option.getOrThrow(HashMap.get(yield* Ref.get(accounts), username));
      assert.notStrictEqual(there.password, before);
      assert.strictEqual(yield* recorded, there.password);
      assert.isEmpty(yield* World.failures);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Tickets about what another customer takes over", (test) => {
  /** Two tickets about the service, by its customer and by a contact, and staff who see them. */
  const asked = Effect.gen(function* () {
    const found = yield* furnished;
    const desk = yield* addDepartment("Support");
    const admin = yield* addAdmin("Ada", [desk]);
    const earlier = yield* open(found.id, desk, found.service.id);
    const second = yield* open(found.id, desk, found.service.id);
    const loose = yield* open(found.id, desk);
    return { ...found, desk, admin, earlier, second, loose, bob: yield* World.addCustomer("Bob") };
  });

  test.effect("go along if staff say so, and name who has written", () =>
    Effect.gen(function* () {
      const { admin, bob, earlier, id, second, service } = yield* asked;
      yield* World.handOver(bob.id, { services: [service.id], tickets: [earlier.id] }).pipe(asAdmin(admin));
      const ticket = yield* staffView(admin, earlier.id);
      assert.strictEqual(ticket.service?.id, service.id);
      const [question] = (yield* view(bob.id, earlier.number)).replies;
      assert.strictEqual(question?.author, "guest");
      assert.strictEqual(yield* answerOf(view(id, earlier.number)), "NotFound");
      // The other one stays with who has written it, and says nothing of the service any more.
      assert.isNull((yield* staffView(admin, second.id)).service);
      assert.strictEqual(yield* answerOf(view(bob.id, second.number)), "NotFound");
    }),
  );

  test.effect("are of the same customer, and in a department of who moves them", () =>
    Effect.gen(function* () {
      const { admin, bob, desk, earlier, service } = yield* asked;
      const eve = yield* World.addCustomer("Eve");
      const hers = yield* open(eve.id, desk);
      const give = (ticket: typeof hers.id, by: typeof admin) =>
        answerOf(World.handOver(bob.id, { services: [service.id], tickets: [ticket] }).pipe(asAdmin(by)));
      assert.strictEqual(yield* give(hers.id, admin), "NotFound");
      const elsewhere = yield* addAdmin("Grace", [yield* addDepartment("Sales")]);
      assert.strictEqual(yield* give(earlier.id, elsewhere), "NotFound");
      assert.strictEqual(yield* give(earlier.id, admin), "done");
    }),
  );

  test.effect("are offered with what has the same domain, to staff who may move them", () =>
    Effect.gen(function* () {
      const { addon, admin, domain, earlier, second, service } = yield* asked;
      yield* operation(
        Writer.use((writer) => writer.update(services).set({ domain: domain.name }).where(eq(services.id, service.id))),
      );
      const ofService = yield* inquiry(Holdings.withService(service.id, true)).pipe(asAdmin(admin));
      assert.deepStrictEqual(
        Array.map(ofService.services, ({ addons, service: { id } }) => [id, Array.map(addons, Struct.get("id"))]),
        [[service.id, [addon.id]]],
      );
      assert.deepStrictEqual(Array.map(ofService.domains, Struct.get("id")), [domain.id]);
      assert.sameMembers(Array.map(ofService.tickets, Struct.get("id")), [earlier.id, second.id]);
      const ofDomain = yield* inquiry(Holdings.withDomain(domain.id, false)).pipe(asAdmin(admin));
      assert.deepStrictEqual(ofDomain, { ...ofService, tickets: [] });
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("A handover", (test) => {
  test.effect("is foreseen without doing it, and told to both customers without naming the other", () =>
    Effect.gen(function* () {
      const { domain, id, service } = yield* furnished;
      const bob = yield* World.addCustomer("Bob");
      yield* World.liveThrough("2025-02-10");
      const handover = {
        customerId: bob.id,
        services: [service.id],
        domains: [domain.id],
        tickets: [],
        isRekeyed: false,
        isMailed: true,
      };
      const ann = yield* addAdmin("Ann");
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      yield* operation(
        TicketBills.bill(ticket.id, {
          description: "Moving the site",
          terms: { _tag: "Fixed", unitPrice: Amount.Price.make(4000), quantity: 1, invoicing: "next" },
          taxable: true,
          offer: { details: "", dueOn: null },
        }),
      ).pipe(asAdmin(ann));
      const withTicket = yield* Holdings.foresee({ ...handover, tickets: [ticket.id] }).pipe(asAdmin(ann));
      assert.deepStrictEqual(Array.filter(withTicket, Consequence.guards.Proposals), [{ _tag: "Proposals", count: 1 }]);
      const found = yield* Holdings.foresee(handover);
      const told = Array.map(
        found,
        Consequence.match({
          Relief: ({ by, isWhole }) => `${isWhole ? "withdrawn" : "reduced"}: ${by.amount}`,
          Settled: ({ to }) => `left: ${to.amount}`,
          Splittable: ({ until }) => `splittable: ${until}`,
          Bill: ({ customer, of }) => `${customer.name}: ${of.amount}`,
          Owed: ({ of }) => `owed again: ${of.amount}`,
          Uncharged: ({ on }) => `not charged: ${on}`,
          Credit: ({ to }) => `credit: ${to.amount}`,
          CreditNote: ({ number }) => `credit note: ${number}`,
          Invoices: ({ count }) => `invoices: ${count}`,
          Proposals: ({ count }) => `proposals: ${count}`,
          Tickets: ({ count }) => `tickets: ${count}`,
          Messages: ({ count }) => `messages: ${count}`,
          Copies: ({ count }) => `copies: ${count}`,
          Files: ({ count }) => `files: ${count}`,
          Mails: ({ count }) => `mails: ${count}`,
          Suspension: ({ from, to }) => `suspended: ${from}, ${to}`,
          Customer: ({ name }) => `customer: ${name}`,
          Renewal: ({ day }) => `renewal: ${day}`,
        }),
      );
      // Both hear of it, the old customer gets a credit note, and the new one an invoice.
      assert.deepStrictEqual(told, ["withdrawn: 1200", "Bob: 1200", "mails: 4"]);
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, id);
      assert.lengthOf(yield* World.unpaid(bob.id), 0);

      yield* World.work;
      yield* Post.clear;
      yield* operation(Holdings.give(handover));
      yield* World.work;
      const letters = yield* Post.letters;
      assert.lengthOf(letters, 4);
      const to = Effect.fnUntraced(function* (customerId: typeof id) {
        const { read } = yield* Database;
        const { email } = yield* known(read.query.customers.findFirst({ where: { id: customerId } }));
        return yield* Effect.fromOption(
          Array.findFirst(
            letters,
            (letter) => letter.to.address === email && String.includes("ada.com")(letter.subject),
          ),
        );
      });
      const gone = yield* to(id);
      const come = yield* to(bob.id);
      assert.match(gone.subject, /^Moved to another customer: .* and ada\.com$/u);
      assert.match(come.subject, /^Moved to your account: /u);
      assert.notInclude(gone.text, "Bob");
      assert.notMatch(come.text, /\bAda\b/u);
    }),
  );
});
