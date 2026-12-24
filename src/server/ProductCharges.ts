/** What some typical customers pay for a product once all that waits is published. */
import { Array, Effect, Option, pipe, Struct } from "effect";

import * as Cycle from "#domain/Cycle";
import * as Discount from "#domain/Discount";
import { memberStates } from "#domain/EuropeanUnion";
import type { ProductId } from "#domain/Ids";
import type { ProductCharge, ProductCharges, TypicalCustomer } from "#domain/ProductCharges";
import { pricesOf } from "#domain/Products";
import * as Rate from "#domain/Rate";
import * as Tax from "#domain/Tax";
import { CountryCode, type CurrencyCode } from "#domain/Text";

import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import { Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import * as ProductDrafts from "./ProductDrafts.ts";
import * as Products from "./Products.ts";
import * as Taxes from "./Taxes.ts";

interface Typical {
  readonly customer: TypicalCustomer;
  readonly discount: Rate.Rate;
  readonly policy: Tax.Policy;
}

/** Some country that is not that of the operator. The first of these is as well known as any. */
const otherThan = (home: CountryCode | null, countries: Array.NonEmptyReadonlyArray<string>): CountryCode =>
  CountryCode.make(
    pipe(
      countries,
      Array.findFirst((country) => country !== home),
      Option.getOrElse(() => Array.headNonEmpty(countries)),
    ),
  );

/** One customer for each way in which taxes differ, and one of each group that pays less. */
const typical = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { ofCompanyAbroad, policyFor } = yield* Taxes.now;
  const home = settings.companyAddress?.country ?? null;
  const neighbour = otherThan(home, ["FR", "DE"]);
  const far = otherThan(home, ["JP", "US"]);
  const personIn = (country: CountryCode): Typical => ({
    customer: { _tag: "Person", country },
    discount: Rate.zero,
    policy: policyFor({ address: { country, area: "" }, taxId: "", confirmedTaxId: null, taxExempt: false }),
  });
  // Whose country is not known counts as someone in that of the operator, with its area.
  const atHome = policyFor({ address: null, taxId: "", confirmedTaxId: null, taxExempt: false });
  const groups = yield* read.query.customerGroups.findMany({
    columns: { id: true, name: true, discount: true },
    where: { discount: { gt: Rate.zero } },
    orderBy: { name: "asc" },
  });
  return [
    { customer: { _tag: "Person", country: home }, discount: Rate.zero, policy: atHome },
    // Within the European Union, people pay the tax of their own country.
    ...(home !== null && Array.contains(memberStates, home) ? [personIn(neighbour)] : []),
    // Nobody is abroad as long as nobody knows where the operator is.
    ...(home === null
      ? []
      : [{ customer: { _tag: "Company", country: neighbour }, discount: Rate.zero, policy: ofCompanyAbroad } as const]),
    personIn(far),
    ...Array.map(groups, ({ discount, id: groupId, name: group }): Typical => ({
      customer: { _tag: "Member", groupId, group },
      discount,
      policy: atHome,
    })),
  ] satisfies ReadonlyArray<Typical>;
});

const isNamed = ({ name, rate }: Tax.Level) => rate > 0 || Struct.keys(name).length > 0;

export const view = Effect.fn("ProductCharges.view")(function* (id: ProductId, wanted: CurrencyCode | undefined) {
  const { payment, taxable } = { ...(yield* Products.view(id)), ...(yield* ProductDrafts.view(id)).parts };
  const currency = Struct.pick(yield* Currencies.chosen(wanted), ["code", "decimals"]);
  const { payType } = Products.paymentColumns(payment);
  const prices = Array.filter(pricesOf(payment), (price) => price.currency === currency.code);
  const offers = Array.getSomes(
    Array.map(payType === "recurring" ? Cycle.Recurring.literals : [payType], (cycle) =>
      Pricing.offerIn({ payType, prices }, cycle),
    ),
  );
  const { reliefFor } = yield* Taxes.now;
  const customers = yield* typical;
  return {
    currency,
    cycles: Array.map(offers, ({ cycle, fees }) => ({
      cycle,
      charges: Array.map(customers, ({ customer, discount, policy }): ProductCharge => {
        const amount = Discount.charged(fees.price, { discount, relief: reliefFor(policy) }, { taxable });
        return {
          customer,
          taxes: taxable ? Array.filter([policy.tax1, policy.tax2], isNamed) : [],
          discount,
          total: Tax.compute(policy, [{ amount, taxable }]).total,
        };
      }),
    })),
  } satisfies ProductCharges;
});
