import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { DomainFacts } from "#domain/Domains";
import type { AdminId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import { Database } from "#server/database/Database";
import * as Findings from "#server/Findings";
import { inquiry } from "#server/Operation";
import * as Registration from "#server/Registration";

import { asAdmin } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const name = HostName.make("example.com");
const later = CalendarDate.make("2027-01-15");

/** What the registrar is asked, and nothing else. */
const asked = World.Outside.use(({ calls }) =>
  Effect.map(
    Ref.get(calls),
    Array.filter((call) => call !== "check"),
  ),
);
const findings = Effect.map(inquiry(Findings.list({})), ({ entries }) =>
  Array.map(entries, ({ found, isTaken, recorded }) => ({ isTaken, recorded, found })),
);
const facts = (values: Partial<DomainFacts> = {}): DomainFacts => ({
  status: "active",
  expiresOn: CalendarDate.make("2026-01-15"),
  nameservers: [HostName.make("ns1.registrar.example"), HostName.make("ns2.registrar.example")],
  ...values,
});
const staff = Effect.map(
  Post.addAdmin({ email: Email.make("grace@example.net"), notices: ["domains"] }),
  ({ id }): AdminId => id,
);

layer(Post.layer, { buildPerTest: true })("What a registrar knows of a domain", (test) => {
  test.effect("is asked about once in so many hours, and more often while the domain is on its way", () =>
    Effect.gen(function* () {
      const { customer } = yield* World.holding({ name: "slowly.com" });
      const { invoice } = yield* World.order(customer.id, { domains: [World.cartDomain("example.com")] });
      yield* World.pay(invoice, "second");
      yield* World.work;
      yield* World.setRules({ syncDomainsEvery: 48, syncComingEvery: 4 });
      const syncs = Effect.map(
        World.waiting,
        Array.filter((task) => task === "sync"),
      );
      yield* Registration.orderSyncs;
      assert.lengthOf(yield* syncs, 2);
      yield* World.work;
      yield* Registration.orderSyncs;
      assert.lengthOf(yield* syncs, 0);
      yield* World.setDay("2025-01-16");
      yield* Registration.orderSyncs;
      assert.lengthOf(yield* syncs, 1);
    }),
  );

  test.effect("is taken over, and staff are told once a day what changed", () =>
    Effect.gen(function* () {
      yield* staff;
      const { domain } = yield* World.holding();
      yield* World.atRegistrar(name, { expiresOn: later });
      yield* Registration.sync(domain);
      // The customer has not paid for the year that was added elsewhere.
      World.isWith(yield* World.domainNow(domain.id), { expiresOn: later, nextDue: "2026-01-15" });
      assert.deepStrictEqual(yield* findings, [
        { isTaken: true, recorded: facts(), found: facts({ expiresOn: later }) },
      ]);
      yield* Registration.sync(domain);
      assert.lengthOf(yield* findings, 1);

      yield* Post.clear;
      yield* World.liveThrough("2025-01-16");
      yield* World.liveThrough("2025-01-17");
      const told = Array.filter(yield* Post.letters, ({ subject }) => subject === "Differences at registrars");
      assert.lengthOf(told, 1);
      assert.include(told[0]?.text ?? "", "Taken over:\nexample.com: 15 Jan 2026 → 15 Jan 2027");
    }),
  );

  test.effect("waits for staff if the operator wants to decide, apart from what was waited for", () =>
    Effect.gen(function* () {
      yield* World.setRules({ followRegistrars: false });
      const { domain } = yield* World.holding();
      yield* World.atRegistrar(name, { status: "transferred_away", expiresOn: later });
      yield* Registration.sync(domain);
      yield* Registration.sync(domain);
      World.isWith(yield* World.domainNow(domain.id), { status: "active", expiresOn: "2026-01-15" });
      const open = {
        isTaken: false,
        recorded: facts(),
        found: facts({ status: "transferred_away", expiresOn: later }),
      };
      assert.deepStrictEqual(yield* findings, [open]);
      assert.lengthOf((yield* inquiry(Findings.list({ only: "open" }))).entries, 1);

      // Who looks at it takes it over.
      yield* Registration.sync(domain).pipe(asAdmin(yield* staff));
      World.isWith(yield* World.domainNow(domain.id), { status: "transferred_away", expiresOn: later });
      assert.deepStrictEqual(yield* findings, [{ ...open, isTaken: true }]);
      assert.lengthOf((yield* inquiry(Findings.list({ only: "open" }))).entries, 0);
    }),
  );

  test.effect("is no difference any more once the record says the same", () =>
    Effect.gen(function* () {
      yield* World.setRules({ followRegistrars: false });
      const { domain } = yield* World.holding();
      yield* World.atRegistrar(name, { expiresOn: later });
      yield* Registration.sync(domain);
      yield* World.atRegistrar(name, { expiresOn: CalendarDate.make("2026-01-15") });
      yield* Registration.sync(domain);
      assert.deepStrictEqual(yield* findings, []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A registration that the registry finishes later", (test) => {
  const slow = HostName.make("slowly.com");

  test.effect("is active and told once the registrar has the domain", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({ name: slow });
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_registration", expiresOn: null });
      assert.strictEqual(yield* World.mailsOf("DomainRegistered"), 0);
      yield* Registration.sync(domain);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_registration" });
      yield* World.atRegistrar(slow, { status: "active" });
      yield* Registration.sync(domain);
      yield* World.work;
      World.isWith(yield* World.domainNow(domain.id), { status: "active", expiresOn: "2026-01-15" });
      assert.strictEqual(yield* World.mailsOf("DomainRegistered"), 1);
      assert.deepStrictEqual(yield* asked, ["register slowly.com"]);
    }),
  );

  test.effect("that came to nothing is told to staff, and can be ordered again", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({ name: slow });
      yield* World.atRegistrar(slow, { status: "cancelled", reason: "The registry refused the name." });
      yield* Registration.sync(domain);
      yield* World.work;
      World.isWith(yield* World.domainNow(domain.id), { status: "pending" });
      assert.strictEqual(yield* World.mailsOf("StaffFailure"), 1);
      assert.strictEqual(yield* World.mailsOf("DomainTransferFailed"), 0);
      const { read } = yield* Database;
      World.isWith(yield* read.query.failures.findFirst(), {
        subject: slow,
        job: { _tag: "Registrar", domainId: domain.id, work: "register" },
      });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The renewal of a domain", (test) => {
  test.effect("can be due some days before the domain expires", () =>
    Effect.gen(function* () {
      yield* World.setRules({ domainsDueBefore: 10, invoiceDaysBefore: 14 });
      const { customer } = yield* World.holding();
      yield* World.liveThrough("2025-12-21");
      assert.deepStrictEqual(yield* World.unpaid(customer.id), []);
      yield* World.liveThrough("2025-12-22");
      const [invoice] = yield* World.unpaid(customer.id);
      World.isWith(invoice, { dueOn: "2026-01-05" });
      assert.deepStrictEqual<unknown>(Array.map(invoice?.items ?? [], Struct.get("periodStart")), ["2026-01-15"]);
    }),
  );
});
