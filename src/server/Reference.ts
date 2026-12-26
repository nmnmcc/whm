/** What the lists and views read of the records that others belong to. */
import { Struct } from "effect";

import type { Amount } from "#domain/Amount";
import { type Agreed, due, type Taxable, type Terms } from "#domain/Discount";
import type { BankAccountId } from "#domain/Ids";
import type { Currency, Money } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type { CustomerName, GroupName, ProductName, ServiceName } from "#domain/Reference";
import type { CustomItem } from "#domain/Services";
import type { Taxation, Taxed } from "#domain/TaxRules";
import type { Translated } from "#domain/Translated";

/** A customer by name and group. */
export const ofName = {
  columns: { id: true, name: true },
  with: { group: { columns: { name: true, hue: true } } },
} as const;

/** What the logs and the search say of a time that wsctl has failed. */
export const ofMistake = {
  columns: { id: true, trace: true, method: true, path: true, device: true, createdAt: true },
  with: { customer: ofName },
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

/** A service by what it is and the domain that it is for. */
export const ofService = { columns: { id: true, domain: true, custom: true }, with: { product: ofProduct } } as const;

interface Item {
  readonly custom: CustomItem | null;
  readonly product: Pick<typeof ProductName.Type, "name"> | null;
}

/** Whether a service is taxed: as its product is, or as staff have written it. */
export const itemTaxable = ({
  custom,
  product,
}: {
  readonly custom: CustomItem | null;
  readonly product: Taxable | null;
}) => custom ?? product ?? { taxable: true };

/** What a service is called. It is one of the products or something else, and the database sees to that. */
export const itemName = ({ custom, product }: Item): Translated => (custom ?? product)?.name ?? {};

export const serviceName = ({
  custom,
  domain,
  id,
  product,
}: Item & Pick<typeof ServiceName.Type, "domain" | "id">): typeof ServiceName.Type => ({
  id,
  domain,
  product: itemName({ custom, product }),
});

interface BankAccountName {
  readonly id: BankAccountId;
  readonly name: string;
  readonly number: string;
}

/** An account of the operator at a bank, by its name there or else by its number. */
export const bankAccountOf = ({ id, name, number }: BankAccountName) => ({
  id,
  name: name === "" ? number : name,
});
