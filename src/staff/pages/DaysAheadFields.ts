/** How early customers can renew a service, for each cycle. */
import { Array, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { DaysAhead } from "#domain/Renewals";

export const DaysAheadFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields.Fields<M, Whole>,
  cell: Form.Cell<DaysAhead, Whole>,
  { label, hint }: { readonly label: string; readonly hint: string },
) =>
  h.fieldset
    .class("stack")
    .children(
      h.legend(label),
      h.p.class("faint small").children(hint),
      ...Array.map(Struct.keys(DaysAhead.fields), (cycle) =>
        fields.integer(Form.at(cell, cycle), { label: words.messages.vocabulary.cycle[cycle] }),
      ),
    );
