/** What staff write in a note, and who reads it. */
import { Array, Option } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import { longestNote, type StaffNoteInput } from "#domain/Notes";
import { ReaderKind, type RoleName } from "#domain/Reader";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { readerCells } from "../../Readers.ts";
import { RecordField } from "../../RecordField.ts";

export const NoteForm = <M>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<typeof StaffNoteInput.Encoded>,
  { back, roles }: { readonly back: string; readonly roles: ReadonlyArray<RoleName> },
) => {
  const { texts, words } = reads;
  const { notes: own } = texts.planning;
  const fields = Fields.of(h, words, form);
  const { kind, role } = readerCells(fields.cell("reader"), roles);
  return fields.form(
    fields.text(fields.cell("title"), { label: own.title }),
    fields.area(fields.cell("text"), {
      label: own.text,
      hint: own.textHint(words.format.number(longestNote)),
      rows: 12,
    }),
    h.div.class("columns").children(
      fields.select(kind, {
        label: own.readers,
        options: Array.map(ReaderKind.literals, (value) => ({ value, label: own.reader[value] })),
      }),
      Option.isSome(role) &&
        fields.select(role.value, {
          label: own.role,
          options: Array.map(roles, ({ id, name }) => ({ value: id, label: name })),
        }),
    ),
    RecordField(h, reads, form, fields.cell("about"), { label: own.about }),
    kind.value !== "Self" &&
      fields.checkbox(fields.cell("readersChange"), { label: own.readersChange, isSwitch: true }),
    fields.checkbox(fields.cell("pinned"), { label: own.pinned, isSwitch: true }),
    fields.finish(words.messages.common.save, back),
  );
};
