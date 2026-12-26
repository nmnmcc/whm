/** Who issued an invoice or who pays it, and the custom fields that it prints, as they are written on the document. */
import { Array, pipe, String } from "effect";
import type { Html } from "effect/ui/html";

import type { Printed } from "#domain/CustomFields";
import type { Party } from "#domain/Party";
import { printedLines } from "#localization/Shown";
import { taxIdLine } from "#localization/TaxId";

import type { Wording } from "./Words.ts";

export const PartyLines = <M>(h: Html.H<M>, words: Wording, party: Party, fields: ReadonlyArray<Printed> = []) =>
  h.div.children(
    ...pipe(
      [
        party.company,
        party.name,
        ...party.address,
        party.country === null ? "" : words.format.country(party.country),
        party.taxId === "" ? "" : taxIdLine(party, words.messages),
        ...printedLines(words, fields),
      ],
      Array.filter(String.isNonEmpty),
      Array.map((line, index) => h.div.key(`${index}`).children(line)),
    ),
  );

/** The custom fields that a line of an invoice prints below what it bills. */
export const FieldLines = <M>(h: Html.H<M>, words: Wording, fields: ReadonlyArray<Printed>) =>
  Array.map(printedLines(words, fields), (line, index) =>
    h.div.key(`field-${index}`).class("faint small").children(line),
  );
