/** Whose mail goes where only once somebody has agreed, and who can say so. */
import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Redacted, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Amount } from "#domain/Amount";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import { Forward } from "#domain/Zone";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import * as ForwardConsents from "#server/ForwardConsents";
import * as Management from "#server/Management";
import { inquiry, operation } from "#server/Operation";
import * as Reach from "#server/Reach";
import * as SiteMail from "#server/SiteMail";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const { answerOf } = Desk;
const nora = Email.make("nora@example.net");

const to = (mailbox: string, target = nora) => Forward.make({ mailbox, target });
const own = to("info", Email.make("sales@example.com"));

/** Acts as the person who owns the account. */
const asCustomer =
  (customerId: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(World.ownerOf(customerId), ({ id }) =>
      Effect.provideService(effect, Actor, { _tag: "User", id, contactId: null, ip: "198.51.100.7" }),
    );

interface Subject<Id> {
  readonly customerId: CustomerId;
  readonly id: Id;
}

/** A customer with a domain whose mail can be forwarded. */
const setting = Effect.gen(function* () {
  yield* World.charge({ records: Amount.make(0), forwards: Amount.make(0) });
  const { domain } = yield* World.holding({ extras: ["forwards"] });
  return { subject: { customerId: domain.customerId, id: domain.id }, as: asCustomer(domain.customerId) };
});

const change = (subject: Subject<DomainId>, added: ReadonlyArray<Forward>, removed: ReadonlyArray<Forward> = []) =>
  Management.changeForwards(subject, { added, removed }).pipe(asCustomer(subject.customerId));

/** What goes on already, and what waits. */
const standing = Effect.fnUntraced(function* (subject: Subject<DomainId>) {
  const { awaited, forwards } = yield* Management.forwards(subject).pipe(asCustomer(subject.customerId));
  return { now: forwards ?? [], waits: Array.map(awaited, Struct.pick(["mailbox", "target"])) };
});

const answer = (token: Redacted.Redacted, agrees: boolean) =>
  answerOf(operation(ForwardConsents.answer(token, { agrees })));
const view = (token: Redacted.Redacted) => inquiry(ForwardConsents.view(token));

const asked = World.Outside.use(({ mails }) =>
  Effect.map(
    Ref.get(mails),
    Array.filter(({ _tag }) => _tag === "ForwardRequested"),
  ),
);

layer(World.layer, { buildPerTest: true })("Mail that a customer forwards to somebody else", (test) => {
  test.effect("begins only once whoever reads there has agreed", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* change(subject, [own, to("press"), to("jobs")]);
      assert.deepStrictEqual(yield* standing(subject), { now: [own], waits: [to("jobs"), to("press")] });

      const token = yield* World.lastLink;
      World.isWith((yield* view(token)) ?? {}, {
        customer: "Ada Lovelace",
        reader: nora,
        addresses: ["jobs@example.com", "press@example.com"],
      });
      assert.strictEqual(yield* answer(token, true), "done");
      yield* World.work;
      assert.deepStrictEqual(yield* standing(subject), { now: [own, to("jobs"), to("press")], waits: [] });
      // The link has done what it was for, and whoever has agreed is not asked again.
      assert.isNull(yield* view(token));
      assert.strictEqual(yield* answer(token, false), "link_expired");
      yield* change(subject, [to("sales")]);
      assert.deepStrictEqual((yield* standing(subject)).waits, []);
    }),
  );

  test.effect("never begins if they decline, take no notice, or the customer thinks better of it", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* change(subject, [to("press")]);
      const first = yield* World.lastLink;
      assert.strictEqual(yield* answer(first, false), "done");
      yield* World.work;
      assert.deepStrictEqual(yield* standing(subject), { now: [], waits: [] });

      yield* TestClock.adjust(Duration.days(1));
      yield* change(subject, [to("press")]);
      const second = yield* World.lastLink;
      yield* change(subject, [], [to("press")]);
      assert.isNull(yield* view(second));
      assert.strictEqual(yield* answer(second, true), "link_expired");

      yield* change(subject, [to("press")]);
      yield* TestClock.adjust(Duration.days(8));
      assert.deepStrictEqual(yield* standing(subject), { now: [], waits: [] });
      assert.strictEqual(yield* answer(second, true), "link_expired");
      assert.strictEqual(yield* answer(Redacted.make("made-up"), true), "link_expired");
    }),
  );

  test.effect("goes on at once to whoever has agreed, also for a member who is not told who that is", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* change(subject, [to("press")]);
      assert.strictEqual(yield* answer(yield* World.lastLink, true), "done");
      yield* World.work;

      const { customerId } = subject;
      const rights = { ...World.rightsTo("domains", "domains.change"), website: HostName.make("example.com") };
      const kim = yield* Desk.addMember(customerId, { rights });
      const asKim = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(Actor, { _tag: "User", id: kim.userId, contactId: kim.id, ip: "198.51.100.8" }),
          Effect.provideService(Reach.OnlyWebsite, { website: rights.website, contactId: kim.id }),
        );
      // The mail to this name goes nowhere yet, so nobody gets mail from there already.
      yield* Management.changeForwards(subject, { added: [], removed: [to("press")] }).pipe(asKim);
      yield* Management.changeForwards(subject, { added: [to("jobs")], removed: [] }).pipe(asKim);
      const { awaited, familiar, forwards } = yield* Management.forwards(subject).pipe(asKim);
      assert.deepStrictEqual([forwards, awaited], [[to("jobs")], []]);
      assert.notInclude(familiar?.addresses ?? [], nora);
    }),
  );

  test.effect("does not wait for a word that was given while the registrar was at work", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* change(subject, [to("press")]);
      assert.strictEqual(yield* answer(yield* World.lastLink, true), "done");
      yield* World.work;
      // Another change was parted before they had agreed, and is written down only now.
      const late = { asked: [to("jobs")], dropped: [] };
      yield* World.onAccount(
        subject.customerId,
        ForwardConsents.record(ForwardConsents.atDomain(subject.id), late),
      ).pipe(asCustomer(subject.customerId));
      yield* World.work;
      assert.deepStrictEqual(yield* standing(subject), { now: [to("press"), to("jobs")], waits: [] });
    }),
  );

  test.effect("leaves whoever has declined alone for a day, and changes nothing then", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* change(subject, [to("press")]);
      assert.strictEqual(yield* answer(yield* World.lastLink, false), "done");
      const again = change(subject, [own, to("press")]);
      assert.strictEqual(yield* answerOf(again), "asked_lately");
      assert.deepStrictEqual(yield* standing(subject), { now: [], waits: [] });
      // The daily work does not forget that they were asked.
      assert.strictEqual(yield* World.dailyWork, 0);
      assert.strictEqual(yield* answerOf(again), "asked_lately");
      assert.lengthOf(yield* asked, 1);
      yield* TestClock.adjust(Duration.days(1));
      assert.strictEqual(yield* answerOf(again), "done");
      assert.deepStrictEqual(yield* standing(subject), { now: [own], waits: [to("press")] });
    }),
  );

  test.effect("reaches one address only so often, however many accounts want that, and changes nothing beyond", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* Effect.forEach(
        Array.makeBy(10, (index) => `Customer ${index}`),
        Effect.fnUntraced(function* (name) {
          const { id: customerId } = yield* World.addCustomer(name);
          const { id } = yield* World.running(customerId, product);
          yield* SiteMail.changeForwards({ customerId, id }, { added: [to("press")], removed: [] }).pipe(
            asCustomer(customerId),
          );
        }),
        { discard: true },
      );
      yield* World.work;
      assert.lengthOf(yield* asked, 10);
      const refused = yield* Effect.flip(change(subject, [own, to("press")]));
      assert.strictEqual(refused._tag, "TooMany");
      assert.deepStrictEqual(yield* standing(subject), { now: [], waits: [] });
    }),
  );

  test.effect("does not fill the box of whoever is asked, and asks only so many", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* Effect.forEach(["a", "b", "c"], (mailbox) => change(subject, [to(mailbox)]), { discard: true });
      yield* change(subject, [], [to("a")]);
      yield* change(subject, [to("a")]);
      yield* World.work;
      assert.lengthOf(yield* asked, 1);
      const strangers = (count: number) =>
        Array.makeBy(count, (index) => to("many", Email.make(`${index}@example.net`)));
      // One change counts as many as it asks.
      assert.strictEqual(yield* answerOf(change(subject, strangers(20))), "too_many_asked");
      yield* change(subject, strangers(19));
      const more = change(subject, [to("many", Email.make("more@example.net"))]);
      assert.strictEqual(yield* answerOf(more), "too_many_asked");
    }),
  );

  test.effect("needs no word for what staff enter, and none is asked for by whoever has not confirmed their own", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* Management.changeForwards(subject, { added: [to("press")], removed: [] });
      assert.deepStrictEqual(yield* standing(subject), { now: [to("press")], waits: [] });

      const { id: customerId } = yield* World.addCustomer("Mallory", { isProven: false });
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const theirs = { customerId, id: service.id };
      const wish = SiteMail.changeForwards(theirs, { added: [to("press")], removed: [] });
      assert.strictEqual(yield* answerOf(wish.pipe(asCustomer(customerId))), "email_not_verified");
      yield* World.work;
      assert.lengthOf(yield* asked, 0);
    }),
  );

  test.effect("waits at a website too, whose name alone does not show that it is the customer's", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const subject: Subject<ServiceId> = { customerId, id: service.id };
      // Anybody can order a website under the domain of somebody else.
      const stranger = to("info", Email.make("boss@example.com"));
      yield* SiteMail.changeForwards(subject, { added: [stranger], removed: [] }).pipe(asCustomer(customerId));
      const before = yield* SiteMail.view(subject).pipe(asCustomer(customerId));
      assert.deepStrictEqual([before.forwards.length, before.awaited.length], [0, 1]);
      assert.strictEqual(yield* answer(yield* World.lastLink, true), "done");
      yield* World.work;
      const after = yield* SiteMail.view(subject).pipe(asCustomer(customerId));
      assert.deepStrictEqual([after.forwards, after.awaited], [[stranger], []]);
      const known = yield* Database.use(({ read }) =>
        read.query.activities.findMany({ where: { customerId }, columns: { activity: true }, orderBy: { id: "asc" } }),
      );
      const deeds = Array.map(known, ({ activity }) => activity._tag);
      assert.includeMembers(deeds, ["ForwardConsentAsked", "ForwardConsentGiven", "SiteForwardsChanged"]);
    }),
  );
});
