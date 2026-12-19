/** Who issued an invoice or who pays it, as it is written on the document. */
import { Array, pipe, String } from "effect";
import type { Html } from "effect/ui/html";

import type { Party } from "#domain/Party";
import { taxIdOf } from "#localization/TaxId";

import type { Wording } from "./Words.ts";

export const PartyLines = <M>(h: Html.H<M>, { format, messages }: Wording, party: Party) =>
  h.div.children(
    ...pipe(
      [
        party.company,
        party.name,
        ...party.address,
        party.country === null ? "" : format.country(party.country),
        party.taxId === "" ? "" : taxIdOf(party, messages),
      ],
      Array.filter(String.isNonEmpty),
      Array.map((line, index) => h.div.key(`${index}`).children(line)),
    ),
  );
