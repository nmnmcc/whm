/** For how long a secret works on that another one replaces, as a form asks it. */
import { Array, DateTime } from "effect";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Replacement } from "#domain/Secrets";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** The days as the form has them, which stand for them in the markup. */
const spans = { "7": 7, "30": 30, "1": 1, "0": 0 } as const;

export const OverlapField = <M, Whole extends object>(
  { format, openedAt }: Wording,
  { profile: { keys: own } }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  days: Form.Cell<Replacement["days"], Whole>,
  {
    endsAnyway,
    label,
  }: {
    readonly label: string;
    /** When it would end by itself, which it does no later for being replaced. */
    readonly endsAnyway: DateTime.Utc | null;
  },
) => {
  const until = (some: number) => {
    const end = DateTime.add(openedAt, { days: some });
    return format.day(format.dayOf(endsAnyway === null ? end : DateTime.min(end, endsAnyway)));
  };
  return fields.select(
    { ...days, value: `${days.value}`, set: (chosen) => days.set(spans[chosen]) },
    {
      label,
      options: Array.map(["7", "30", "1", "0"] as const, (value) => ({
        value,
        label: value === "0" ? own.atOnce : own.lasts(format.days(spans[value]), until(spans[value])),
      })),
    },
  );
};
