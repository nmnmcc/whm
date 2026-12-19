/** What the lists and views read of the records that others belong to. */

/** A customer by name, with the currency of all amounts in the account. */
export const ofCustomer = {
  columns: { id: true, name: true },
  with: { money: { columns: { code: true, decimals: true } } },
} as const;

export const ofInvoice = { columns: { id: true, number: true, status: true } } as const;
export const ofOrder = { columns: { id: true, number: true } } as const;
export const ofProduct = { columns: { id: true, name: true } } as const;
