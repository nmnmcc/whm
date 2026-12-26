/** How a domain gets from one customer to another by themselves, and who can have a hand in that. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Agreed } from "#domain/Discount";
import type { DomainTerms } from "#domain/DomainOffers";
import { Refused } from "#domain/Errors";
import type { CustomerId, DomainId, UserId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { CurrencyCode, Email, HostName } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as DomainOffers from "#server/DomainOffers";
import * as Domains from "#server/Domains";
import * as Erasure from "#server/Erasure";
import { inquiry, ofAccount, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const bobs = Email.make("bob@example.org");
/** What was offered on the first day is open until then. */
const lastDay = CalendarDate.make("2025-01-29");

const asUser = (id: UserId) => Effect.provideService(Actor, { _tag: "User", id, contactId: null, ip: "198.51.100.7" });

/** Why something was refused, or how else it ended. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

type Holder = { readonly id: CustomerId; readonly ownerId: UserId };

const offer = ({ id, ownerId }: Holder, domainId: DomainId, email = bobs) =>
  outcome(World.onAccount(id, DomainOffers.offer(ownerId, domainId, { email })).pipe(asUser(ownerId)));
const withdraw = ({ id, ownerId }: Holder, domainId: DomainId) =>
  outcome(World.onAccount(id, DomainOffers.withdraw(domainId)).pipe(asUser(ownerId)));
const offeredTo = ({ id, ownerId }: Holder) => inquiry(ofAccount(id)(DomainOffers.list(ownerId))).pipe(asUser(ownerId));
const accept = ({ id, ownerId }: Holder, domainId: DomainId, terms: DomainTerms) =>
  outcome(operation(DomainOffers.accept(ownerId, id, domainId, terms)).pipe(asUser(ownerId)));
const decline = ({ ownerId }: Holder, domainId: DomainId) =>
  outcome(operation(DomainOffers.decline(ownerId, domainId)).pipe(asUser(ownerId)));
const openOffer = ({ id }: Holder, domainId: DomainId) => inquiry(ofAccount(id)(DomainOffers.ofDomain(domainId)));

/** What somebody reads of the only domain that is offered to them. */
const read = Effect.fnUntraced(function* (holder: Holder) {
  const [found, ...others] = yield* offeredTo(holder);
  assert.lengthOf(others, 0);
  return yield* Effect.orDie(Effect.fromNullishOr(found));
});
const termsFor = (holder: Holder) =>
  Effect.flatMap(read(holder), ({ terms }) => Effect.orDie(Effect.fromNullishOr(terms)));

const logged = (id: CustomerId) =>
  Database.use(({ read: { query } }) =>
    Effect.map(
      query.activities.findMany({ where: { customerId: id }, orderBy: { id: "asc" } }),
      Array.flatMap(({ activity }) =>
        activity._tag === "DomainOffered" ||
        activity._tag === "DomainOfferWithdrawn" ||
        activity._tag === "DomainOfferDeclined" ||
        activity._tag === "DomainHandedOver"
          ? [activity._tag]
          : [],
      ),
    ),
  );

/** Ada has a domain, and Bob an account. */
const both = Effect.gen(function* () {
  const { customer: ada, domain } = yield* World.holding();
  const bob = yield* World.addCustomer("Bob", { email: bobs });
  return { ada, bob, domain };
});
const isOf = (id: DomainId, { id: holder }: Holder) =>
  Effect.map(World.domainNow(id), ({ customerId }) => customerId === holder);

layer(Post.layer, { buildPerTest: true })("A domain that is offered to another customer", (test) => {
  test.effect("stays where it is until somebody accepts, and is theirs with the time that is paid for then", () =>
    Effect.gen(function* () {
      const { ada, bob, domain } = yield* both;
      yield* Post.clear;
      assert.strictEqual(yield* offer(ada, domain.id), "done");
      yield* Post.send;
      const letter = yield* Post.letterTo(bobs);
      assert.include(letter.text, "example.com");
      assert.include(letter.text, `/domains?offer=${domain.id}`);
      assert.deepInclude(yield* openOffer(ada, domain.id), { email: bobs, until: lastDay });
      assert.isTrue(yield* isOf(domain.id, ada));

      const found = yield* read(bob);
      const { expiresOn, name, nextDue, registrant } = domain;
      assert.deepInclude(found, { id: domain.id, name, giver: "Ada Lovelace", expiresOn, until: lastDay });
      const terms = yield* termsFor(bob);
      assert.deepInclude(terms, { from: nextDue, years: 1, isAutomatic: true });
      assert.strictEqual(yield* accept(bob, domain.id, terms), "done");
      assert.deepInclude(yield* World.domainNow(domain.id), { customerId: bob.id, expiresOn, nextDue });
      const seen = yield* inquiry(ofAccount(bob.id)(Domains.view(domain.id)));
      assert.deepStrictEqual(seen.registrant, registrant);
      assert.deepStrictEqual(yield* logged(ada.id), ["DomainOffered", "DomainHandedOver"]);
      // Nobody accepts it twice.
      assert.deepStrictEqual(yield* offeredTo(bob), []);
      assert.strictEqual(yield* accept(bob, domain.id, terms), "NotFound");
    }),
  );

  test.effect("costs the one who accepts what they have read, or stays where it is", () =>
    Effect.gen(function* () {
      const { customer: ada, domain } = yield* World.holding();
      const agencies = yield* World.addGroup("Agencies", { discount: Rate.make(10_000) });
      const bob = yield* World.addCustomer("Bob", { email: bobs, groupId: agencies.id });
      yield* World.liveThrough("2026-01-10");
      const [renewal] = yield* World.unpaid(ada.id);
      assert.strictEqual(renewal?.total, 1200);
      yield* offer(ada, domain.id);
      const terms = yield* termsFor(bob);
      // It was billed to Ada already, who has not paid it.
      assert.deepInclude(terms, { from: domain.nextDue, renewal: World.dollars(1080) });

      yield* operation(
        Writer.use((writer) => writer.update(tables.domains).set({ recurringAmount: Agreed.make(2400) })),
      );
      assert.strictEqual(yield* accept(bob, domain.id, terms), "price_changed");
      assert.isTrue(yield* isOf(domain.id, ada));
      assert.lengthOf(yield* World.unpaid(ada.id), 1);

      const later = yield* termsFor(bob);
      assert.strictEqual(yield* accept(bob, domain.id, later), "done");
      assert.lengthOf(yield* World.unpaid(ada.id), 0);
      yield* World.liveThrough("2026-01-11");
      const [billed, ...others] = yield* World.unpaid(bob.id);
      assert.lengthOf(others, 0);
      assert.strictEqual(billed?.total, later.renewal.amount);
    }),
  );

  test.effect("is seen only by whoever has shown that the address is theirs", () =>
    Effect.gen(function* () {
      const { customer: ada, domain } = yield* World.holding();
      yield* offer(ada, domain.id);
      const mallory = yield* World.addCustomer("Mallory", { email: bobs, isProven: false });
      const grace = yield* World.addCustomer("Grace");
      const terms = {
        from: domain.nextDue,
        renewal: World.dollars(1200),
        years: 1,
        isAutomatic: true,
      };
      assert.deepStrictEqual([yield* offeredTo(mallory), yield* offeredTo(grace)], [[], []]);
      assert.strictEqual(yield* accept(mallory, domain.id, terms), "email_not_verified");
      assert.strictEqual(yield* accept(grace, domain.id, terms), "NotFound");
      assert.deepStrictEqual(
        [yield* decline(mallory, domain.id), yield* decline(grace, domain.id)],
        ["NotFound", "NotFound"],
      );
      assert.isTrue(yield* isOf(domain.id, ada));
      assert.isNotNull(yield* openOffer(ada, domain.id));
    }),
  );

  test.effect("is open to the last address alone, and not after two weeks or once it is taken back", () =>
    Effect.gen(function* () {
      const { ada, bob, domain } = yield* both;
      const grace = yield* World.addCustomer("Grace", { email: Email.make("grace@example.org") });
      yield* offer(ada, domain.id);
      const terms = yield* termsFor(bob);
      yield* offer(ada, domain.id, Email.make("grace@example.org"));
      assert.deepStrictEqual(yield* offeredTo(bob), []);
      assert.strictEqual(yield* accept(bob, domain.id, terms), "NotFound");
      yield* termsFor(grace);

      assert.strictEqual(yield* withdraw(ada, domain.id), "done");
      assert.strictEqual(yield* withdraw(ada, domain.id), "NotFound");
      assert.deepStrictEqual(yield* offeredTo(grace), []);

      yield* offer(ada, domain.id);
      yield* World.setDay("2025-01-29");
      assert.lengthOf(yield* offeredTo(bob), 1);
      yield* World.setDay("2025-01-30");
      assert.deepStrictEqual(yield* offeredTo(bob), []);
      assert.strictEqual(yield* accept(bob, domain.id, terms), "NotFound");
      assert.isNull(yield* openOffer(ada, domain.id));
      yield* World.dailyWork;
      assert.lengthOf(yield* Database.use(({ read: { query } }) => query.domainOffers.findMany()), 0);
    }),
  );

  test.effect("is offered no more once whoever offered it could do so no longer", () =>
    Effect.gen(function* () {
      const { ada, bob, domain } = yield* both;
      const kim = yield* Desk.addMember(ada.id, { rights: World.rightsTo("domains.transfer") });
      const offering = offer({ id: ada.id, ownerId: kim.userId }, domain.id);
      assert.strictEqual(yield* offering, "done");
      const terms = yield* termsFor(bob);

      // The address may be their own.
      yield* World.onAccount(ada.id, Contacts.editRights(kim.id, World.rightsTo("domains")));
      assert.deepStrictEqual(yield* offeredTo(bob), []);
      assert.isNull(yield* openOffer(ada, domain.id));
      assert.strictEqual(yield* accept(bob, domain.id, terms), "NotFound");
      yield* World.onAccount(ada.id, Contacts.editRights(kim.id, World.rightsTo("domains.transfer")));
      assert.lengthOf(yield* offeredTo(bob), 1);
      yield* World.onAccount(ada.id, Contacts.remove(kim.id));
      assert.strictEqual(yield* accept(bob, domain.id, terms), "NotFound");

      // One who only gets to another website has no say about this one.
      const rights = { ...World.rightsTo("domains.transfer"), website: HostName.make("elsewhere.example") };
      const lee = yield* Desk.addMember(ada.id, { email: Email.make("lee@example.org"), rights });
      yield* offer({ id: ada.id, ownerId: lee.userId }, domain.id);
      assert.strictEqual(yield* accept(bob, domain.id, terms), "NotFound");
      assert.isTrue(yield* isOf(domain.id, ada));
    }),
  );

  test.effect("stays with its customer if it is declined, who is told", () =>
    Effect.gen(function* () {
      const { ada, bob, domain } = yield* both;
      yield* offer(ada, domain.id);
      yield* Post.send;
      yield* Post.clear;
      assert.strictEqual(yield* decline(bob, domain.id), "done");
      yield* Post.send;
      const letter = yield* Post.onlyLetter;
      assert.include(letter.text, bobs);
      assert.include(letter.text, "example.com");
      assert.isTrue(yield* isOf(domain.id, ada));
      assert.isNull(yield* openOffer(ada, domain.id));
      assert.deepStrictEqual(yield* logged(ada.id), ["DomainOffered", "DomainOfferDeclined"]);
    }),
  );

  test.effect("does not go to an account that pays in another currency", () =>
    Effect.gen(function* () {
      const { customer: ada, domain } = yield* World.holding();
      const yuki = yield* World.addCustomer("Yuki", { email: bobs, currency: CurrencyCode.make("JPY") });
      yield* offer(ada, domain.id);
      assert.isNull((yield* read(yuki)).terms);
      const terms = { from: domain.nextDue, renewal: World.dollars(1200), years: 1, isAutomatic: true };
      assert.strictEqual(yield* accept(yuki, domain.id, terms), "handover_other_currency");
      assert.isTrue(yield* isOf(domain.id, ada));
    }),
  );

  test.effect("is offered only by whoever has it and has confirmed their own address, and not to a crowd", () =>
    Effect.gen(function* () {
      const { ada, bob, domain } = yield* both;
      assert.strictEqual(yield* offer(bob, domain.id), "NotFound");
      const mallory = yield* World.addCustomer("Mallory", { isProven: false });
      assert.strictEqual(yield* offer(mallory, domain.id), "email_not_verified");
      yield* World.order(ada.id, { domains: [World.cartDomain("ada.com")] });
      const unpaid = yield* Effect.orDie(
        Effect.flatMap(
          Database.use(({ read: { query } }) => query.domains.findFirst({ where: { name: HostName.make("ada.com") } })),
          Effect.fromNullishOr,
        ),
      );
      assert.strictEqual(yield* offer(ada, unpaid.id), "domain_not_in_state");
      yield* Effect.forEach(Array.range(1, 10), (number) =>
        Effect.map(offer(ada, domain.id), (ended) => assert.strictEqual(ended, "done", `${number}`)),
      );
      assert.strictEqual(yield* offer(ada, domain.id), "TooMany");
    }),
  );

  test.effect("is forgotten once staff give the domain away, or the address belongs to nobody any more", () =>
    Effect.gen(function* () {
      const { ada, bob, domain } = yield* both;
      const grace = yield* World.addCustomer("Grace");
      yield* offer(ada, domain.id);
      yield* World.handOver(grace.id, { domains: [domain.id] });
      assert.deepStrictEqual(yield* offeredTo(bob), []);
      yield* offer(grace, domain.id);
      yield* operation(Erasure.forgetCopies([bobs]));
      assert.isNull(yield* openOffer(grace, domain.id));
    }),
  );
});
