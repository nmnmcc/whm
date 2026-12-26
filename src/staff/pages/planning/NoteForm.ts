/** What staff write in a note, and what its author decides about it. */
import { Array, Option } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { longestNote, type StaffNoteInput, type StaffNoteText } from "#domain/Notes";
import { ReaderKind, type RoleName } from "#domain/Reader";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { readerCells } from "../../Readers.ts";
import { RecordField } from "../../RecordField.ts";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

const written = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  { texts, words: { format } }: Reads,
  { text, title }: { readonly title: Form.Cell<string, Whole>; readonly text: Form.Cell<string, Whole> },
) => {
  const { notes: own } = texts.planning;
  return [
    fields.text(title, { label: own.title }),
    fields.area(text, { label: own.text, hint: own.textHint(format.number(longestNote)), rows: 12 }),
  ] as const;
};

/** What a note says, for those whom its author lets change that. */
export const NoteTextForm = <M>(
  h: Html.H<M>,
  reads: Reads,
  form: Fields.Parts<typeof StaffNoteText.Encoded>,
  { back }: { readonly back: string },
) => {
  const fields = Fields.of(h, reads.words, form);
  return fields.form(
    ...written(fields, reads, { title: fields.cell("title"), text: fields.cell("text") }),
    fields.finish(reads.words.messages.common.save, back),
  );
};

export const NoteForm = <M>(
  h: Html.H<M>,
  reads: Reads,
  form: Fields.Parts<typeof StaffNoteInput.Encoded>,
  { back, roles }: { readonly back: string; readonly roles: ReadonlyArray<RoleName> },
) => {
  const { texts, words } = reads;
  const { notes: own } = texts.planning;
  const fields = Fields.of(h, words, form);
  const { kind, role } = readerCells(fields.cell("reader"), roles);
  return fields.form(
    ...written(fields, reads, { title: fields.cell("title"), text: fields.cell("text") }),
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
