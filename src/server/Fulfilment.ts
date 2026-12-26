/** What a paid invoice changes besides the books, and what becomes of that when its payment turns out to be none. */
import { Array, Effect, Layer, Result } from "effect";

import * as Acceptance from "./Acceptance.ts";
import * as Affiliates from "./Affiliates.ts";
import * as Corrections from "./Corrections.ts";
import { Database } from "./database/Database.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import type { Item } from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { auditAccount } from "./Operation.ts";
import * as PaymentLinks from "./PaymentLinks.ts";
import * as Services from "./Services.ts";
import * as Upgrades from "./Upgrades.ts";

type Step<A extends ReadonlyArray<unknown>> = (
  ...about: A
) => ReturnType<(typeof Ledger.Delivery)["Service"]["deliver"]>;

/**
 * Something that a payment brings. Nothing is brought without a word on how it
 * is taken back, so that a payment that is taken out of the books and one that
 * never came leave the same behind.
 */
interface Consequence<A extends ReadonlyArray<unknown>> {
  readonly bring: Step<A>;
  readonly takeBack: Step<A>;
}

/** What stays although nobody has paid for it, because it cannot be undone and is owed for as long as its line is. */
const stays = () => Effect.void;

/** What becomes of each record that the lines of an invoice name in some column, with those lines. */
const each = <K extends "domainExtraId" | "domainId" | "meterId" | "serviceId" | "upgradeId">(
  key: K,
  { bring, takeBack }: Consequence<[id: NonNullable<Item[K]>, lines: ReadonlyArray<Item>, invoice: Ledger.Invoice]>,
): Consequence<[Ledger.Invoice]> => {
  const all =
    (step: typeof bring): Step<[Ledger.Invoice]> =>
    (invoice) => {
      const items = Corrections.billedOf(invoice);
      const ids = Array.dedupe(Array.filterMap(items, (item) => Result.fromNullishOr(item[key], () => undefined)));
      return Effect.forEach(
        ids,
        (id) =>
          step(
            id,
            Array.filter(items, (item) => item[key] === id),
            invoice,
          ),
        { discard: true },
      );
    };
  return { bring: all(bring), takeBack: all(takeBack) };
};

/** In the order in which they are brought. They are taken back in the opposite one. */
const consequences: ReadonlyArray<Consequence<[Ledger.Invoice]>> = [
  each("serviceId", { bring: Services.paid, takeBack: Services.retract }),
  each("serviceId", {
    bring: (id, _, invoice) => Affiliates.earn(invoice, id),
    takeBack: (id, _, invoice) => Affiliates.forfeit(invoice, id),
  }),
  each("domainId", { bring: Domains.paid, takeBack: Domains.retract }),
  // How long an extra is paid for depends on its domain.
  each("domainExtraId", { bring: DomainExtras.paid, takeBack: DomainExtras.retract }),
  each("upgradeId", { bring: Upgrades.paid, takeBack: stays }),
  each("meterId", { bring: (_, lines) => Services.relieve(lines), takeBack: stays }),
  {
    bring: Effect.fnUntraced(function* ({ id: invoiceId }) {
      const { read } = yield* Database;
      const orders = yield* read.query.orders.findMany({ where: { invoiceId }, columns: { id: true } });
      yield* Effect.forEach(orders, ({ id }) => Acceptance.paid(id), { discard: true });
    }),
    takeBack: stays,
  },
  {
    bring: Effect.fnUntraced(function* (invoice) {
      yield* auditAccount({ _tag: "InvoicePaid", ...Ledger.reference(invoice) });
      if (invoice.payable > 0 && (yield* Ledger.TellsOfPaid)) {
        yield* mailCustomer(invoice.customerId, { _tag: "InvoicePaid", invoiceId: invoice.id });
      }
      yield* PaymentLinks.settled(invoice.id);
    }),
    // The ledger says itself which payment it has lost, and what is owed again is reminded of as before.
    takeBack: stays,
  },
];

export const layer = Layer.succeed(Ledger.Delivery, {
  deliver: Effect.fn("Fulfilment.deliver")((invoice) =>
    Effect.forEach(consequences, ({ bring }) => bring(invoice), { discard: true }),
  ),
  retract: Effect.fn("Fulfilment.retract")((invoice) =>
    Effect.forEach(Array.reverse(consequences), ({ takeBack }) => takeBack(invoice), { discard: true }),
  ),
});
