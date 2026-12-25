/** What another country or a tax ID would do to the taxes of a customer, before they save it. */
import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";

import type { CustomerId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { type Residence as Place, TaxComparison } from "#domain/Residence";
import { CountryCode } from "#domain/Text";
import type { ContactPermission } from "#domain/Vocabulary";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Residence from "#server/Residence";
import * as TaxRules from "#server/TaxRules";

import { answerOf } from "../support/desk.ts";
import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const addRule = (country: string, rate: number) =>
  operation(
    TaxRules.add({
      level: 1,
      name: { en: "VAT", de: "USt." },
      country: CountryCode.make(country),
      area: null,
      rate: Rate.make(rate),
      follows: false,
    }),
  );

const compared = (
  id: CustomerId,
  place: Place,
  permissions: ReadonlyArray<ContactPermission> = ["profile", "billing"],
) => inquiry(ofAccount(id)(Residence.compare(World.contactOf(id, permissions), place)));

/** Somebody in Germany with a service for 10 dollars a month, at a shop in Germany that adds taxes. */
const start = Effect.gen(function* () {
  yield* World.setRules({ companyAddress: addressIn("DE"), companyTaxId: "DE 111 111 111", taxes: true });
  yield* addRule("DE", 19_000);
  yield* addRule("AT", 20_000);
  const { id } = yield* World.addCustomer("Ada", { address: addressIn("DE") });
  const product = yield* World.addProduct({ prices: { monthly: 1000 } });
  const service = yield* World.running(id, product);
  return { id, service };
});

const austria = CountryCode.make("AT");
const vat = (rate: number) => ({ name: { en: "VAT", de: "USt." }, rate: Rate.make(rate) });

layer(World.layer, { buildPerTest: true })("The taxes of a customer", (test) => {
  test.effect("are compared with those of another country, and nothing is changed by that", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start;
      const { after, before, nextInvoiceOn } = yield* compared(id, { country: austria }).pipe(
        Effect.tap(Schema.decodeEffect(Schema.toType(TaxComparison), exact)),
      );
      assert.deepStrictEqual(before, {
        levels: [vat(19_000)],
        month: { taxes: World.dollars(190), total: World.dollars(1190) },
      });
      assert.deepStrictEqual(after, {
        levels: [vat(20_000)],
        month: { taxes: World.dollars(200), total: World.dollars(1200) },
      });
      assert.isNotNull(nextInvoiceOn);
      assert(nextInvoiceOn !== null && service.nextDue !== null && nextInvoiceOn <= service.nextDue);
      const { after: home } = yield* compared(id, { country: CountryCode.make("DE") });
      assert.deepStrictEqual(home, before);
    }),
  );

  test.effect("say nothing of money to whoever may not see it", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      const { after, before } = yield* compared(id, { country: austria }, ["profile"]);
      assert.deepStrictEqual([before.month, after.month], [null, null]);
      assert.deepStrictEqual(after.levels, [vat(20_000)]);
    }),
  );

  test.effect("are not worked out for an area that the country does not have", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      const nowhere = compared(id, { country: CountryCode.make("US"), area: "Nowhere" });
      assert.strictEqual(yield* answerOf(nowhere), "address_area_unknown");
    }),
  );
});
