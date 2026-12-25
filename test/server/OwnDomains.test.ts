import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { Amount } from "#domain/Amount";
import { OwnDomainView } from "#domain/OwnDomains";
import { HostName } from "#domain/Text";
import type { ContactPermission } from "#domain/Vocabulary";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import type { Domain } from "#server/Domains";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OwnDomains from "#server/OwnDomains";

import * as World from "../support/world.ts";

const name = HostName.make("example.com");

/** What the page of a domain tells a contact with these rights. */
const page = ({ customerId }: Domain, ...permissions: ReadonlyArray<ContactPermission>) =>
  Effect.gen(function* () {
    const session = World.contactOf(customerId, ["domains", ...permissions]);
    const view = yield* inquiry(ofAccount(customerId)(OwnDomains.named(session, name)));
    // Nothing is in it that its schema does not tell.
    return yield* Schema.decodeEffect(Schema.toType(OwnDomainView), { onExcessProperty: "error" })(view);
  });

layer(World.layer, { buildPerTest: true })("A domain on the pages of its customer", (test) => {
  test.effect("says what is due for it next, and what its renewal costs in each stage after the expiry", () =>
    Effect.gen(function* () {
      yield* World.charge({ grace: Amount.make(500), redemption: Amount.make(8000), idProtection: Amount.make(100) });
      const { domain } = yield* World.holding({ extras: ["idProtection"] }, { graceDays: 10, redemptionDays: 10 });
      const { late, outlook } = yield* page(domain);
      World.isWith(outlook ?? undefined, { day: "2026-01-15", price: World.dollars(1300), isAutomatic: true });
      const renewal = World.dollars(1300);
      assert.deepStrictEqual<unknown>(late, [
        {
          stage: "grace",
          from: "2026-01-15",
          until: "2026-01-25",
          renewal,
          fee: World.dollars(500),
          total: World.dollars(1800),
        },
        {
          stage: "redemption",
          from: "2026-01-26",
          until: "2026-02-04",
          renewal,
          fee: World.dollars(8000),
          total: World.dollars(9300),
        },
      ]);

      // The stages are those that the domain comes to, and their prices those that are billed.
      yield* World.liveThrough("2026-01-02");
      yield* World.liveThrough("2026-01-25");
      World.isWith(yield* page(domain), { status: "grace", late });
      yield* World.liveThrough("2026-01-26");
      const now = yield* page(domain);
      World.isWith(now, { status: "redemption", late });
      World.isWith(now.outlook ?? undefined, { price: World.dollars(9300), isAutomatic: false });
      yield* World.liveThrough("2026-02-05");
      World.isWith(yield* page(domain), { status: "expired", late: [], outlook: null });
    }),
  );

  test.effect("names the invoice for its renewal and what is charged for it only to whoever sees the invoices", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      yield* World.addPayMethod(customer.id);
      yield* World.liveThrough("2026-01-02");
      const [invoice] = yield* World.unpaid(customer.id);
      const told = yield* page(domain, "billing");
      World.isWith(told.outlook?.invoice ?? undefined, { id: invoice?.id });
      World.isWith(told.outlook?.method ?? undefined, { label: "4242" });
      const { outlook } = yield* page(domain);
      World.isWith(outlook ?? undefined, {
        price: told.outlook?.price,
        day: told.outlook?.day,
        method: null,
        invoice: null,
      });
    }),
  );

  test.effect("shows its website to those who may see services", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      World.isWith(yield* page(domain, "services"), { website: null });
      const { id } = yield* World.running(customer.id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      World.isWith((yield* page(domain, "services")).website ?? undefined, { id, site: name });
      World.isWith(yield* page(domain), { website: null });
    }),
  );

  test.effect("is found by its name, first the one that goes on", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id: _, extras: __, ...values } = domain;
      yield* operation(
        Writer.use((writer) => writer.insert(tables.domains).values({ ...values, status: "transferred_away" })),
      );
      World.isWith(yield* page(domain), { id: domain.id, status: "active" });
      const other = yield* World.addCustomer("Grace Hopper");
      const theirs = OwnDomains.named(World.contactOf(other.id, ["domains"]), name);
      World.isWith(yield* Effect.flip(inquiry(ofAccount(other.id)(theirs))), { _tag: "NotFound" });
      assert.notStrictEqual(customer.id, other.id);
    }),
  );
});
