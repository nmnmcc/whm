import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, pipe, Ref, String, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Email, Extension, HostName } from "#domain/Text";
import type { DomainKind } from "#domain/Vocabulary";
import * as Acceptance from "#server/Acceptance";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Extensions from "#server/Extensions";
import { inquiry, operation } from "#server/Operation";
import * as Registration from "#server/Registration";
import * as Reports from "#server/Reports";
import * as Templates from "#server/Templates";

import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const name = HostName.make("example.com");

const setAutoRenew = (domain: Domains.Domain, isOn: boolean) =>
  World.onAccount(domain.customerId, Domains.setAutoRenew(domain.id, isOn));

/** The notices that are written down, as their message and their distance from the expiry. */
const notices = Database.use(({ read }) =>
  Effect.map(
    read.query.domainNotices.findMany({ orderBy: { id: "asc" } }),
    Array.map(({ days, expiresOn, message }) => `${message} ${days} ${expiresOn}`),
  ),
);

layer(Post.layer, { buildPerTest: true })("The expiry of a domain", (test) => {
  test.effect("is told before and after, on each day once, and when nobody can renew the domain any more", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      yield* setAutoRenew(domain, false);
      yield* Post.clear;
      for (const day of ["2025-12-15", "2025-12-16", "2025-12-17", "2026-01-08", "2026-01-15", "2026-01-18"]) {
        yield* World.liveThrough(day);
        yield* World.liveThrough(day);
      }
      assert.deepStrictEqual(yield* notices, [
        "DomainExpiring -30 2026-01-15",
        "DomainExpiring -7 2026-01-15",
        "DomainExpired 3 2026-01-15",
      ]);
      yield* World.liveThrough("2026-03-01");
      assert.deepStrictEqual(Array.drop(yield* notices, 3), ["DomainEnded 45 2026-01-15"]);

      const subjects = pipe(
        yield* Post.letters,
        Array.filter(({ to }) => to.address === customer.email),
        Array.map(Struct.get("subject")),
      );
      assert.deepStrictEqual(subjects, [
        "example.com, expires on 15 Jan 2026",
        "example.com, expires on 15 Jan 2026",
        "example.com, expired on 15 Jan 2026",
        "example.com, can no longer be renewed",
      ]);
    }),
  );

  test.effect("is told with the latest notice alone after some days without the daily work", () =>
    Effect.gen(function* () {
      yield* World.holding();
      yield* World.liveThrough("2026-01-10");
      assert.deepStrictEqual(yield* notices, ["DomainExpiring -7 2026-01-15"]);
    }),
  );

  test.effect("is told although the domain renews by itself, and begins anew after it was renewed", () =>
    Effect.gen(function* () {
      const { customer } = yield* World.holding();
      yield* Post.clear;
      yield* World.liveThrough("2025-12-16");
      assert.include((yield* Post.letterTo(customer.email)).text, "Automatic renewal: On, US$12.00\n");
      yield* World.liveThrough("2026-01-05");
      const [renewal] = yield* World.unpaid(customer.id);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "renewal");
      yield* World.work;
      yield* World.liveThrough("2026-01-16");
      yield* World.liveThrough("2026-12-16");
      assert.deepStrictEqual(yield* notices, ["DomainExpiring -30 2026-01-15", "DomainExpiring -30 2027-01-15"]);
    }),
  );

  test.effect("is told to the registrant as well, who sees no page of the account, and the proof names both", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const holder = Email.make("holder@example.net");
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.domains).set({ registrant: { ...World.registrant, email: holder } }),
        ),
      );
      yield* Post.clear;
      yield* World.liveThrough("2025-12-16");
      assert.notInclude((yield* Post.letterTo(holder)).text, "https://my.example/domains");
      assert.include((yield* Post.letterTo(customer.email)).text, `https://my.example/domains/example.com`);

      const { notices: proofs } = yield* inquiry(Domains.staffView(domain.id));
      assert.sameMembers(
        Array.flatMap(proofs, ({ mails }) => Array.map(mails, ({ error, recipient }) => `${recipient} ${error}`)),
        [`${customer.email} null`, `${holder} null`],
      );
      const { rows } = yield* inquiry(
        Reports.view("domain_notices", {
          from: CalendarDate.make("2025-12-01"),
          // The moment is that of the database, whose clock the tests do not set.
          until: CalendarDate.make("2099-12-31"),
        }),
      );
      assert.lengthOf(rows, 2);
    }),
  );

  test.effect("is not written down as told while staff do not want the message to be sent", () =>
    Effect.gen(function* () {
      yield* World.holding();
      yield* operation(Templates.change({ messages: ["DomainExpiring"], change: "off" }));
      yield* World.liveThrough("2025-12-16");
      assert.deepStrictEqual(yield* notices, []);
      yield* operation(Templates.change({ messages: ["DomainExpiring"], change: "on" }));
      yield* World.liveThrough("2025-12-17");
      assert.deepStrictEqual(yield* notices, ["DomainExpiring -30 2026-01-15"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The transfer of a domain", (test) => {
  test.effect("is told when it begins and when the domain has come", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({ kind: "transfer" });
      assert.strictEqual(yield* World.mailsOf("DomainTransferBegun"), 1);
      assert.strictEqual(yield* World.mailsOf("DomainTransferred"), 0);
      yield* World.atRegistrar(name, { status: "active" });
      yield* Registration.sync(domain);
      yield* Registration.sync(domain);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("DomainTransferred"), 1);
      World.isWith(yield* World.domainNow(domain.id), { status: "active" });
    }),
  );

  test.effect("that came to nothing is told with its reason, and staff can begin it again", () =>
    Effect.gen(function* () {
      const { calls, mails } = yield* World.Outside;
      const { domain } = yield* World.holding({ kind: "transfer" });
      const reason = "The code was rejected.";
      yield* World.atRegistrar(name, { status: "cancelled", reason });
      yield* Registration.sync(domain);
      yield* World.work;
      World.isWith(yield* World.domainNow(domain.id), { status: "pending" });
      const told = Array.filter(yield* Ref.get(mails), ({ _tag }) => _tag === "DomainTransferFailed");
      assert.deepStrictEqual<unknown>(told, [{ _tag: "DomainTransferFailed", domainId: domain.id, reason }]);
      assert.strictEqual(yield* World.mailsOf("StaffFailure"), 1);

      const [failure, ...others] = yield* World.failures;
      assert(failure !== undefined);
      assert.lengthOf(others, 0);
      World.isWith(failure, { subject: name, trouble: { _tag: "Elsewhere", detail: reason } });

      yield* Registration.transfer(domain);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer" });
      assert.lengthOf(
        Array.filter(yield* Ref.get(calls), (call) => call === "transfer example.com"),
        2,
      );
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A domain that the operator has at the registrar already", (test) => {
  /** Orders a domain that the registrar has in the account of the operator. */
  const ordering = Effect.fnUntraced(function* (kind: DomainKind) {
    const { calls, domains } = yield* World.Outside;
    yield* Ref.update(domains, HashMap.set(name, World.registered()));
    const { domain } = yield* World.holding({ kind });
    const isTold = Effect.map(Ref.get(calls), Array.some(String.startsWith(kind)));
    return { domain, domains, isTold };
  });

  test.effect("does not go to whoever orders its transfer or its registration", () =>
    Effect.gen(function* () {
      const { domain, domains, isTold } = yield* ordering("transfer");
      World.isWith(yield* World.domainNow(domain.id), { status: "pending", orderedFrom: null });
      assert.isFalse(yield* isTold);
      const [failure, ...others] = yield* World.failures;
      assert.lengthOf(others, 0);
      assert.strictEqual(failure?.trouble._tag, "Elsewhere");

      // Trying it again does not make it theirs.
      assert.isTrue(yield* Effect.isFailure(Registration.transfer(domain)));
      World.isWith(yield* World.domainNow(domain.id), { status: "pending" });

      yield* Ref.set(domains, HashMap.empty());
      yield* Registration.transfer(domain);
      assert.isTrue(yield* isTold);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer", orderedFrom: null });
    }),
  );

  test.effect("is theirs if it was ordered for them and only the answer got lost", () =>
    Effect.gen(function* () {
      const { domain } = yield* ordering("transfer");
      yield* operation(Domains.update(domain.id, { orderedFrom: domain.registrar }));
      yield* Registration.transfer(domain);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer", orderedFrom: null });
    }),
  );

  test.effect("is not registered for a customer either, when nobody could tell that it is taken", () =>
    Effect.gen(function* () {
      const { domain, isTold } = yield* ordering("register");
      World.isWith(yield* World.domainNow(domain.id), { status: "pending", orderedFrom: null });
      assert.isFalse(yield* isTold);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A domain that waits for staff", (test) => {
  const told = World.Outside.use(({ calls }) => Ref.get(calls));
  /** An order of a domain that waits and of one that does not. */
  const ordered = Effect.gen(function* () {
    yield* operation(Extensions.change({ extensions: [Extension.make(".com")], acceptanceRequired: true }));
    yield* operation(World.addExtension(".org", { registrar: "namesilo" }));
    const { id } = yield* World.addCustomer();
    const domains = [World.cartDomain("example.com"), World.cartDomain("example.org")];
    const { invoice, order } = yield* World.order(id, { domains });
    return { accept: World.onAccount(id, Acceptance.accept(order.id)), invoice };
  });

  test.effect("is registered once its order is accepted after the payment, unlike others", () =>
    Effect.gen(function* () {
      const { accept, invoice } = yield* ordered;
      yield* World.pay(invoice, "first");
      yield* World.work;
      assert.deepStrictEqual(yield* told, ["register example.org"]);
      yield* accept;
      yield* World.work;
      assert.deepStrictEqual(yield* told, ["register example.org", "register example.com"]);
    }),
  );

  test.effect("is registered once it is paid for after its order was accepted", () =>
    Effect.gen(function* () {
      const { accept, invoice } = yield* ordered;
      yield* accept;
      yield* World.work;
      assert.deepStrictEqual(yield* told, []);
      yield* World.pay(invoice, "first");
      yield* World.work;
      assert.sameMembers([...(yield* told)], ["register example.org", "register example.com"]);
    }),
  );
});
