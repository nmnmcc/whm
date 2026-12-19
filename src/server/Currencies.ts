/** Amounts that the operator sets once for everyone, such as a fee, in the currency of a customer. */
import { Effect } from "effect";

import type * as Amount from "#domain/Amount";
import { Charge } from "#domain/Charge";
import { convert, type Quoted } from "#domain/Money";
import * as Rate from "#domain/Rate";

import { Database } from "./database/Database.ts";
import { known } from "./Operation.ts";

/** The currency in which the operator thinks. */
export const standard = Database.use(({ read }) =>
  known(read.query.currencies.findFirst({ where: { isDefault: true } })),
);

/** An amount of the operator's currency in another one. */
export const local = (amount: Amount.Amount, currency: Quoted) =>
  Effect.map(standard, (own) => convert(amount, own, currency));

/** What a fee or commission on an amount is. A fixed one is set in the operator's currency. */
export const charge = (self: Charge, amount: Amount.Amount, currency: Quoted) =>
  Charge.match(self, {
    Share: ({ rate }) => Effect.succeed(Rate.of(amount, rate)),
    Fixed: (fixed) => local(fixed.amount, currency),
  });
