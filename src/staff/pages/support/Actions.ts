/** What a rule or a plan does with a ticket: the fields to choose it, and how it is told. */
import { Array, Option } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import { Writing } from "#components/Writing";
import type { TicketAction } from "#domain/Automation";
import { beginningOf } from "#domain/Markdown";
import { Priority } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type Choices, colleaguesIn, departmentsIn, placeholdersIn, statusesIn } from "./Desk.ts";

interface Told {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

export const ActionFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: Told,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<typeof TicketAction.Encoded, Whole>,
  { colleagues, departments, statuses }: Choices,
) => {
  const fields = Fields.of(h, words, form);
  const { actions: own, tickets } = texts.support;
  const { vocabulary } = words.messages;
  const none = own.unchanged;
  const note = Form.at(cell, "note");
  const answer = Form.at(cell, "answer");
  const pinned = Form.at(cell, "pinned");
  return h.div.class("stack").children(
    fields.optionalSelect(Form.at(cell, "status"), {
      label: tickets.state,
      none,
      isExpected: true,
      options: statusesIn(words, statuses),
    }),
    fields.optionalSelect(Form.at(cell, "departmentId"), {
      label: tickets.department,
      none,
      isExpected: true,
      options: departmentsIn(words, departments),
    }),
    fields.optionalSelect(Form.at(cell, "priority"), {
      label: texts.support.newTicket.priority,
      none,
      isExpected: true,
      options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
    }),
    fields.optionalSelect(Form.at(cell, "assigneeId"), {
      label: tickets.assignee,
      none,
      isExpected: true,
      options: colleaguesIn(colleagues, null, tickets.me),
    }),
    fields.optionalSelect<"pinned" | "unpinned">(
      {
        path: pinned.path,
        value: pinned.value === null ? null : pinned.value ? "pinned" : "unpinned",
        set: (chosen) => pinned.set(chosen === null ? null : chosen === "pinned"),
      },
      {
        label: own.pin,
        none,
        isExpected: true,
        options: [
          { value: "pinned", label: own.pinned },
          { value: "unpinned", label: own.unpinned },
        ],
      },
    ),
    Writing(h, words, form, note, {
      isOwn: true,
      field: (control) => fields.area(note, { label: own.note, rows: 2, control }),
    }),
    Writing(h, words, form, answer, {
      isOwn: true,
      ready: [placeholdersIn(texts)],
      field: (control) => fields.area(answer, { label: own.answer, hint: own.answerHint, rows: 4, control }),
    }),
  );
};

const labelOf = <A extends string>(
  options: ReadonlyArray<{ readonly value: A; readonly label: string }>,
  value: A | null,
) =>
  Option.match(
    Array.findFirst(options, (option) => option.value === value),
    { onNone: () => null, onSome: ({ label }) => label },
  );

/** What happens to a ticket, part by part. */
export const Doings = <M>(
  h: Html.H<M>,
  { texts, words }: Told,
  { answer, assigneeId, departmentId, note, pinned, priority, status }: TicketAction,
  { colleagues, departments, statuses }: Choices,
) => {
  const { actions: own, newTicket, tickets } = texts.support;
  return Facts(h, [
    [tickets.state, labelOf(statusesIn(words, statuses), status)],
    [tickets.department, labelOf(departmentsIn(words, departments), departmentId)],
    [newTicket.priority, priority === null ? null : words.messages.vocabulary.priority[priority]],
    [tickets.assignee, labelOf(colleaguesIn(colleagues, null, tickets.me), assigneeId)],
    [own.pin, pinned === null ? null : pinned ? own.pinned : own.unpinned],
    [own.note, beginningOf(note, 80)],
    [own.answer, beginningOf(answer, 80)],
  ]);
};
