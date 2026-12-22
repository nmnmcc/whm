/** The fields for the record of a service or a domain, in the groups in which staff look for them. */
import type { View } from "effect/ui";

import type { Fields } from "#components/Fields";

type Children<M> = View.Children<M>;

export interface Grouped<What, Where, Money, Dates> {
  readonly what: What;
  readonly where: Where;
  readonly money: Money;
  readonly dates: Dates;
}

export const RecordGroups = <
  M,
  Whole extends object,
  const What extends Children<M>,
  const Where extends Children<M>,
  const Money extends Children<M>,
  const Dates extends Children<M>,
>(
  fields: Fields<M, Whole>,
  labels: Grouped<string, string, string, string>,
  { dates, money, what, where }: Grouped<What, Where, Money, Dates>,
) => [
  fields.group("what", { label: labels.what }, ...what),
  where.length > 0 && fields.group("where", { label: labels.where }, ...where),
  fields.group("money", { label: labels.money }, ...money),
  fields.group("dates", { label: labels.dates }, ...dates),
];
