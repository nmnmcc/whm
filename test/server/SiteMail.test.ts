import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Redacted, Ref, Stream } from "effect";

import type { CustomerId } from "#domain/Ids";
import type { MailboxEdit, NewMailbox, SiteForward } from "#domain/SiteMail";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as SiteMail from "#server/SiteMail";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Acts as the person who owns the account. */
const asCustomer =
  (customerId: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(World.ownerOf(customerId), ({ id }) =>
      Effect.provideService(effect, Actor, { _tag: "User", id, contactId: null, ip: "" }),
    );

const activities = (count: number) =>
  Database.use(({ read }) => read.query.activities.findMany({ orderBy: { id: "desc" }, limit: count }));

const calls = Effect.flatMap(World.Outside, (outside) => Ref.get(outside.calls));

const mailbox: NewMailbox = {
  name: "sales",
  password: Redacted.make("a long secret phrase"),
  quotaMegabytes: 500,
  tells: null,
};

const forward = (name: string, target: string): SiteForward => ({ mailbox: name, target: Email.make(target) });

const setting = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
  return { customerId, service, subject: { customerId, id: service.id }, as: asCustomer(customerId) };
});

layer(World.layer, { buildPerTest: true })("The mail of a service", (test) => {
  test.effect("is told by the panel, with its mailboxes, its forwards and what becomes of the rest", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      assert.isTrue((yield* Provisioning.abilities(subject)).mail);
      World.isWith(yield* as(SiteMail.view(subject)), {
        mailboxes: [{ address: "info@example.com", usedMegabytes: 12.5, quotaMegabytes: 500, suspended: false }],
        forwards: [],
        unmatched: { _tag: "Refused" },
        awaited: [],
      });
    }),
  );

  test.effect("gets, changes and loses mailboxes, and the log keeps the address of each", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      yield* as(SiteMail.addMailbox(subject, mailbox));
      const edit: MailboxEdit = { password: null, quotaMegabytes: null };
      yield* as(SiteMail.editMailbox(subject, "sales@example.com", edit));
      yield* as(SiteMail.editMailbox(subject, "sales@example.com", { ...edit, password: mailbox.password }));
      const { mailboxes } = yield* as(SiteMail.view(subject));
      assert.deepStrictEqual(
        Array.map(mailboxes, ({ address, quotaMegabytes }) => [address, quotaMegabytes]),
        [
          ["info@example.com", 500],
          ["sales@example.com", null],
        ],
      );
      yield* as(SiteMail.removeMailbox(subject, "sales@example.com"));
      assert.strictEqual((yield* as(SiteMail.view(subject))).mailboxes.length, 1);
      assert.deepStrictEqual(Array.takeRight(yield* calls, 4), [
        "mailbox sales@example.com",
        "mailbox sales@example.com",
        "mailbox sales@example.com password",
        "mailbox sales@example.com removed",
      ]);
      const logged = yield* activities(4);
      assert.deepStrictEqual(
        Array.map(logged, ({ activity, actor }) => [
          activity._tag,
          "address" in activity ? activity.address : "",
          actor,
        ]),
        [
          ["MailboxRemoved", "sales@example.com", "customer"],
          ["MailboxChanged", "sales@example.com", "customer"],
          ["MailboxChanged", "sales@example.com", "customer"],
          ["MailboxMade", "sales@example.com", "customer"],
        ],
      );
    }),
  );

  // At some panels wsctl could change every mailbox of the server, so the panel alone would not stop anyone.
  test.effect("is never that of others, whatever address one names", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      const { id: other } = yield* World.addCustomer();
      const theirs = { customerId: other, id: subject.id };
      const before = yield* calls;
      const strange = "info@neighbour.example";
      const failures = yield* Effect.all([
        Effect.flip(as(SiteMail.editMailbox(subject, strange, { password: mailbox.password, quotaMegabytes: null }))),
        Effect.flip(as(SiteMail.removeMailbox(subject, strange))),
        Effect.flip(as(SiteMail.profile(subject, strange))),
        Effect.flip(as(SiteMail.setUnmatched(subject, { _tag: "Kept", mailbox: strange }))),
        Effect.flip(as(SiteMail.changeForwards(subject, { removed: [forward("ceo", "ceo@example.org")], added: [] }))),
        Effect.flip(asCustomer(other)(SiteMail.view(theirs))),
        Effect.flip(asCustomer(other)(SiteMail.addMailbox(theirs, mailbox))),
        Effect.flip(asCustomer(other)(SiteMail.removeMailbox(theirs, "info@example.com"))),
        Effect.flip(asCustomer(other)(SiteMail.setUnmatched(theirs, { _tag: "Discarded" }))),
      ]);
      assert.deepStrictEqual(
        Array.map(failures, ({ _tag }) => _tag),
        Array.map(failures, () => "NotFound"),
      );
      assert.deepStrictEqual(yield* calls, before);
    }),
  );

  test.effect("is forwarded from one address to several, and only what is not there yet is made", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      const first = forward("team", "a@example.org");
      const second = forward("team", "b@example.org");
      // For what staff enter, nobody has to agree.
      yield* SiteMail.changeForwards(subject, { removed: [], added: [first, second] });
      yield* SiteMail.changeForwards(subject, { removed: [first], added: [second, forward("jobs", "a@example.org")] });
      assert.deepStrictEqual((yield* as(SiteMail.view(subject))).forwards, [second, forward("jobs", "a@example.org")]);
      const [last] = yield* activities(1);
      assert.strictEqual(last?.activity._tag, "SiteForwardsChanged");
    }),
  );

  test.effect("to unknown addresses goes where the customer says", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      yield* as(SiteMail.setUnmatched(subject, { _tag: "Kept", mailbox: "info@example.com" }));
      assert.deepStrictEqual((yield* as(SiteMail.view(subject))).unmatched, {
        _tag: "Kept",
        mailbox: "info@example.com",
      });
      const [last] = yield* activities(1);
      assert.strictEqual(last?.activity._tag, "UnmatchedMailChanged");
    }),
  );

  test.effect("sends the settings of a new mailbox to one address, and not to any number of them", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      const told = (index: number) =>
        as(SiteMail.addMailbox(subject, { ...mailbox, name: `n${index}`, tells: Email.make("mira@example.org") }));
      yield* told(0);
      const waiting = yield* World.Outside.use((outside) => Ref.get(outside.waiting));
      const written = Array.flatMap(waiting, ({ job }) =>
        job._tag === "Mail" && job.message._tag === "MailboxSettings" ? [[job.recipient, job.message]] : [],
      );
      assert.deepStrictEqual(written, [
        [
          { _tag: "Addresses", customerId: subject.customerId, to: [Email.make("mira@example.org")] },
          { _tag: "MailboxSettings", serviceId: subject.id, address: "n0@example.com" },
        ],
      ]);
      yield* Effect.forEach(Array.range(1, 9), told, { discard: true });
      const before = yield* calls;
      const failure = yield* Effect.flip(told(10));
      assert.strictEqual(failure._tag, "TooMany");
      assert.deepStrictEqual(yield* calls, before);
    }),
  );

  test.effect("sends them to nobody for a customer whose own address may be somebody else's", () =>
    Effect.gen(function* () {
      const { as, customerId, subject } = yield* setting;
      const { id } = yield* World.ownerOf(customerId);
      yield* operation(
        Writer.use((writer) => writer.update(tables.users).set({ verifiedAt: null }).where(eq(tables.users.id, id))),
      );
      const before = yield* calls;
      const told = as(SiteMail.addMailbox(subject, { ...mailbox, tells: Email.make("mira@example.org") }));
      assert.strictEqual(yield* answerOf(told), "email_not_verified");
      assert.deepStrictEqual(yield* calls, before);
      yield* as(SiteMail.addMailbox(subject, mailbox));
    }),
  );

  test.effect("makes a file by which an Apple device sets itself up, and which holds no password", () =>
    Effect.gen(function* () {
      const { as, subject } = yield* setting;
      const { content, name, type } = yield* as(SiteMail.profile(subject, "info@example.com"));
      const text = yield* Stream.mkString(Stream.decodeText(content));
      assert.strictEqual(name, "info@example.com.mobileconfig");
      assert.strictEqual(type, "application/x-apple-aspen-config");
      assert.include(text, '<plist version="1.0">');
      assert.include(text, "<key>IncomingMailServerHostName</key><string>one.example.net</string>");
      assert.include(text, "<key>IncomingMailServerPortNumber</key><integer>993</integer>");
      assert.notInclude(text, "<key>IncomingPassword</key>");
    }),
  );

  test.effect("is listed for all running services at once, without those whose panel does not answer", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(customerId, productId);
      yield* World.order(customerId, { products: [World.cartProduct(productId)] });
      const all = asCustomer(customerId)(SiteMail.allMailboxes(customerId));
      assert.deepStrictEqual(yield* all, [{ mailbox: `info@${service.domain}`, hostname: "one.example.net" }]);
      const { id: other } = yield* World.addCustomer();
      assert.deepStrictEqual(yield* asCustomer(other)(SiteMail.allMailboxes(other)), []);
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, World.unreachable);
      assert.deepStrictEqual(yield* all, []);
    }),
  );
});
