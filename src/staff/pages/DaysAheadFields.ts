/** How early customers can renew a service, for each cycle. */
import { Array, Struct } from "effect";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { DaysAhead } from "#domain/Renewals";

export const DaysAheadFields = <M, Whole extends object>(
  words: Wording,
  fields: Fields.Fields<M, Whole>,
  cell: Form.Cell<DaysAhead, Whole>,
  { unit, ...options }: Fields.Labelled & { readonly unit: (days: number) => string },
) =>
  fields.group(
    cell.path,
    options,
    ...Array.map(Struct.keys(DaysAhead.fields), (cycle) => {
      const days = Form.at(cell, cycle);
      return fields.integer(days, { label: words.messages.vocabulary.cycle[cycle], unit: unit(days.value) });
    }),
  );
