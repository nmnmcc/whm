/** What the lists and views read of the records that others belong to. */
import { Struct } from "effect";

import type { Amount } from "#domain/Amount";
import { type Agreed, due, type Taxable, type Terms } from "#domain/Discount";
import type { Currency, Money } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type { CustomerName, GroupName } from "#domain/Reference";
import type { Taxation, Taxed } from "#domain/TaxRules";

/** A customer by name and group. */
export const ofName = {
  columns: { id: true, name: true },
  with: { group: { columns: { name: true, hue: true } } },
} as const;

/** The same with the currency of all amounts in the account. */
export const ofCustomer = {
  ...ofName,
  with: { ...ofName.with, money: { columns: { code: true, decimals: true } } },
} as const;

/** A customer with everything that decides what they pay for what was agreed. */
export const ofPayer = {
  ...ofCustomer,
  columns: { ...ofCustomer.columns, address: true, taxExempt: true, taxId: true, confirmedTaxId: true },
  with: { ...ofCustomer.with, group: { columns: { name: true, hue: true, discount: true } } },
} as const;

export interface Payer extends Omit<typeof CustomerName.Type, "group">, Taxed {
  readonly money: Currency;
  readonly group: (typeof GroupName.Type & { readonly discount: Rate.Rate }) | null;
}

/** Who pays, and how what was agreed becomes what they pay now. */
export const payerFrom = ({ group, id, money: currency, name, ...taxed }: Payer, taxation: Taxation) => {
  const relief = taxation.reliefFor(taxation.policyFor(taxed));
  const terms: Terms = { discount: group?.discount ?? Rate.zero, relief };
  return {
    customer: { id, name, group: group === null ? null : Struct.pick(group, ["name", "hue"]) },
    money: (amount: Amount): Money => ({ amount, currency }),
    due: (agreed: Agreed, what: Taxable): Money => ({ amount: due(agreed, terms, what), currency }),
  };
};

export const ofInvoice = { columns: { id: true, number: true, status: true } } as const;
export const ofOrder = { columns: { id: true, number: true } } as const;
export const ofProduct = { columns: { id: true, name: true } } as const;
