/** Whose mail goes where only once somebody has agreed, and who can say so. */
import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Redacted, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Amount } from "#domain/Amount";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { Email } from "#domain/Text";
import { Forward } from "#domain/Zone";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import * as ForwardConsents from "#server/ForwardConsents";
import * as Management from "#server/Management";
import { inquiry, operation } from "#server/Operation";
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

  test.effect("does not fill the box of whoever is asked, and asks only so many", () =>
    Effect.gen(function* () {
      const { subject } = yield* setting;
      yield* Effect.forEach(["a", "b", "c"], (mailbox) => change(subject, [to(mailbox)]), { discard: true });
      yield* change(subject, [], [to("a")]);
      yield* change(subject, [to("a")]);
      yield* World.work;
      assert.lengthOf(yield* asked, 1);
      yield* change(
        subject,
        Array.makeBy(19, (index) => to("many", Email.make(`${index}@example.net`))),
      );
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
