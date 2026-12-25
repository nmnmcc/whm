/** What a list of notes and the page of a note say alike. */
import { Array, Option } from "effect";

import type { Wording } from "#components/Words";
import type { StaffNoteEntry } from "#domain/Notes";
import type { Reader, RoleName } from "#domain/Reader";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** Who reads a note. A role is called by its name. */
export const readersText = (
  { texts: { planning } }: { readonly texts: StaffTexts },
  roles: ReadonlyArray<RoleName>,
  reader: Reader,
): string =>
  reader._tag === "Role"
    ? Option.match(
        Array.findFirst(roles, ({ id }) => id === reader.roleId),
        { onNone: () => planning.notes.reader.Role, onSome: ({ name }) => name },
      )
    : planning.notes.reader[reader._tag];

/** How many of the boxes in a note are ticked, if it has any. */
export const boxesText = ({ format }: Wording, { all, ticked }: StaffNoteEntry["boxes"]): string | null =>
  all === 0 ? null : `${format.number(ticked)} / ${format.number(all)}`;
