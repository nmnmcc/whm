/** What the lists and views read of the records that others belong to. */
import { Struct } from "effect";

import type { Amount } from "#domain/Amount";
import { type Agreed, due } from "#domain/Discount";
import type { Currency, Money } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type { CustomerName, GroupName, ProductName, ServiceName } from "#domain/Reference";
import type { CustomItem } from "#domain/Services";
import type { Translated } from "#domain/Translated";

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

/** A customer with what they pay for what was agreed. */
export const ofPayer = {
  ...ofCustomer,
  with: { ...ofCustomer.with, group: { columns: { name: true, hue: true, discount: true } } },
} as const;

interface Payer extends Omit<typeof CustomerName.Type, "group"> {
  readonly money: Currency;
  readonly group: (typeof GroupName.Type & { readonly discount: Rate.Rate }) | null;
}

export const payerFrom = ({ group, money: currency, ...customer }: Payer) => ({
  customer: { ...customer, group: group === null ? null : Struct.pick(group, ["name", "hue"]) },
  money: (amount: Amount): Money => ({ amount, currency }),
  due: (agreed: Agreed): Money => ({ amount: due(agreed, group?.discount ?? Rate.zero), currency }),
});

export const ofInvoice = { columns: { id: true, number: true, status: true } } as const;
export const ofOrder = { columns: { id: true, number: true } } as const;
export const ofProduct = { columns: { id: true, name: true } } as const;

/** A service by what it is and the domain that it is for. */
export const ofService = { columns: { id: true, domain: true, custom: true }, with: { product: ofProduct } } as const;

interface Item {
  readonly custom: CustomItem | null;
  readonly product: Pick<typeof ProductName.Type, "name"> | null;
}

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
