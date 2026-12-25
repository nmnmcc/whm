/** What a promotion would do to an order, for staff who are still writing it. */
import { Array, Effect, Option, Predicate } from "effect";

import * as Amount from "#domain/Amount";
import { isRecurring } from "#domain/Cycle";
import * as Discount from "#domain/Discount";
import type { PromotionTrial, PromotionTrialResult } from "#domain/Promotions";

import { Database } from "./database/Database.ts";
import { refuse } from "./Ledger.ts";
import { asked, first, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { wordingFor } from "./Wording.ts";

const lowered = (listed: Amount.Amount, off: Amount.Amount) => ({ listed, off, price: Amount.subtract(listed, off) });

/** What a promotion that nobody can use yet would do to one thing that somebody orders. */
export const tryOut = Effect.fn("PromotionTrials.tryOut")(function* ({
  currency: code,
  item,
  promotion,
}: PromotionTrial) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const currency = yield* asked(
    read.query.currencies.findFirst({ where: { code }, columns: { code: true, decimals: true } }),
  );
  const given = { ...promotion, products: Array.map(promotion.products, (id) => ({ id })) };
  const isPayable = Discount.isIn(promotion.discount, code);
  if (item._tag === "Domain") {
    const { prices, tld } = yield* asked(
      first(Pricing.findExtensions({ currency: code, groupId: null }, [item.extension])),
    );
    const listed = Option.getOrNull(Array.findFirst(prices, ({ years }) => years === item.years))?.[item.kind] ?? null;
    if (Predicate.isNull(listed)) return yield* refuse("domain_not_offered");
    const isFor = Pricing.namesDomain(given, item, tld);
    const off =
      isFor && isPayable
        ? Discount.off(promotion.discount, { price: listed, setup: Amount.zero }, code).price
        : Amount.zero;
    return {
      currency,
      rule: isFor ? (off > 0 ? null : "promotion_not_valid") : "promotion_other_domains",
      first: lowered(listed, off),
      setup: null,
      renewals: [],
    } satisfies PromotionTrialResult;
  }
  const product = yield* asked(Pricing.findProduct(item.product, code));
  const wording = wordingFor({ language: settings.language, region: null, timeZone: null }, settings);
  const listed = yield* Pricing.list(
    product,
    { seesHidden: true, wording },
    { choices: [], cycle: item.cycle, quantity: 1 },
  );
  const isFor = Pricing.covers(given, product, listed.cycle);
  const off = isFor ? Pricing.offAll(promotion.discount, listed, code) : Pricing.free;
  const renewal = (from: number, until: number | null) => ({
    from,
    until,
    ...lowered(listed.fees.price, Pricing.offRenewal(given, product, listed, from, code)),
  });
  const isLimited = promotion.recurring && Predicate.isNotNull(promotion.renewals);
  return {
    currency,
    rule: !isFor
      ? promotion.domains !== null || !Pricing.covers({ ...given, cycles: [] }, product, listed.cycle)
        ? "promotion_other_products"
        : "promotion_other_cycle"
      : off.price + off.setup > 0
        ? null
        : "promotion_not_valid",
    first: lowered(listed.fees.price, off.price),
    setup: listed.fees.setup === 0 ? null : lowered(listed.fees.setup, off.setup),
    renewals: !isRecurring(listed.cycle)
      ? []
      : isLimited
        ? [renewal(1, promotion.renewals), renewal((promotion.renewals ?? 0) + 1, null)]
        : [renewal(1, null)],
  } satisfies PromotionTrialResult;
});
