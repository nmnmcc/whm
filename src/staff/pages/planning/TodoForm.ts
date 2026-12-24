/** What staff say of a to-do: what is to be done, until when, by whom, and in which steps. Only the first is needed. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Colleague } from "#domain/Support";
import type { TodoInput } from "#domain/Todos";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { RecordField } from "../../RecordField.ts";

export const TodoForm = <M>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<typeof TodoInput.Encoded>,
  {
    back,
    colleagues,
    isLeft = false,
  }: {
    readonly back: string;
    readonly colleagues: ReadonlyArray<Colleague>;
    /** Whether wsctl wrote it down itself, and it stays about what it is about. */
    readonly isLeft?: boolean;
  },
) => {
  const { texts, words } = reads;
  const { todos: own } = texts.planning;
  const fields = Fields.of(h, words, form);
  return fields.form(
    fields.text(fields.cell("title"), { label: own.what }),
    fields.area(fields.cell("text"), { label: own.details, rows: 4 }),
    h.div.class("columns").children(
      fields.optionalDay(fields.cell("dueOn"), { label: own.dueOn }),
      fields.optionalSelect(fields.cell("assigneeId"), {
        label: own.assignee,
        none: own.nobody,
        options: Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
      }),
    ),
    !isLeft && RecordField(h, reads, form, fields.cell("about"), { label: own.about }),
    fields.entries(fields.cell("steps"), {
      label: own.steps,
      add: own.addStep,
      blank: { title: "" },
      isOrdered: true,
      entry: (step) => fields.text(Form.at(step, "title"), { label: own.step }),
    }),
    fields.finish(words.messages.common.save, back),
  );
};
