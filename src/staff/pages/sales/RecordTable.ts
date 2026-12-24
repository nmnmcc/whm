/** What is on record of a service or a domain beside what its server or registrar says of it now, line by line. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type * as Form from "#components/Form";
import { Status } from "#components/Show";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export interface RecordLine<M> {
  readonly name: string;
  /** With what the record is changed. */
  readonly field: Form.Drawn<M>;
  /** What is there. Nothing if nobody says, or nobody was asked. */
  readonly there?: string;
  readonly isSame?: boolean;
  /** Makes the record say the same, where it can. */
  readonly adopting?: Form.Drawn<M> | false;
}

export const RecordTable = <M>(
  h: Html.H<M>,
  words: Wording,
  { sales: { records: own } }: StaffTexts,
  /** What the other side is called. */
  there: string,
  first: RecordLine<M>,
  /** Those that this record does not have are left out. */
  ...others: ReadonlyArray<RecordLine<M> | false>
) => {
  const rows: Array.NonEmptyReadonlyArray<RecordLine<M>> = [first, ...Array.filter(others, (line) => line !== false)];
  return Rows(h, words, {
    rows,
    key: ({ name }) => name,
    columns: [
      { name: own.field, cell: ({ name }) => name },
      { name: own.here, cell: ({ field }) => h.div.class("cell-field cell-wide").children(field) },
      {
        name: there,
        cell: ({ isSame = false, there: said }) =>
          said === undefined ? "–" : isSame ? said : h.span.class("late").children(said),
      },
      {
        name: own.result,
        isShort: true,
        isNumber: true,
        cell: ({ adopting = false, isSame = false, there: said }) =>
          said === undefined
            ? "–"
            : isSame
              ? Status(h, "good", own.same)
              : adopting === false
                ? Status(h, "bad", own.differs)
                : adopting,
      },
    ],
  });
};
