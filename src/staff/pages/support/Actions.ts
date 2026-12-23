/** What a rule or a plan does with a ticket: the fields to choose it, and how it is told. */
import { Array, Option, pipe, Schema } from "effect";
import type { Html } from "effect/ui/html";

import { keptText, QuestionField } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import type { FieldSetting, TicketAction } from "#domain/Automation";
import { questionOf } from "#domain/CustomFields";
import { beginningOf } from "#domain/Markdown";
import { askedBy, type DepartmentField } from "#domain/Support";
import { Priority } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type Choices, colleaguesIn, departmentsIn, placeholdersIn, statusesIn } from "./Desk.ts";

interface Told {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** The custom fields of a department that rules and plans can set: all but passwords. */
const settableIn = (departments: Choices["departments"], departmentId: string | null): ReadonlyArray<DepartmentField> =>
  Array.filter(askedBy(departments, departmentId), ({ shape }) => shape._tag !== "Password");

/** What a field is set to at first: a tick is ticked, and a text empty. */
const firstValue = ({ shape }: DepartmentField): FieldSetting["value"] => (shape._tag === "Tick" ? true : "");

/** The custom field that an action sets, of the department that the ticket is in then, and what it is set to. */
const SettingFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: Told,
  fields: Fields.Fields<M, Whole>,
  setting: Form.Cell<typeof FieldSetting.Encoded | null, Whole>,
  settable: ReadonlyArray<DepartmentField>,
) => {
  const own = texts.support.actions;
  const chosen = Array.findFirst(settable, ({ id }) => id === setting.value?.fieldId);
  return h.div.class("stack").children(
    fields.optionalSelect(
      {
        path: `${setting.path}.fieldId`,
        value: setting.value?.fieldId ?? null,
        set: (id) =>
          setting.set(
            Option.match(
              Array.findFirst(settable, (field) => field.id === id),
              { onNone: () => null, onSome: (field) => ({ fieldId: field.id, value: firstValue(field) }) },
            ),
          ),
      },
      {
        label: own.field,
        none: own.unchanged,
        options: Array.map(settable, ({ id, name }) => ({ value: id, label: words.translate(name) })),
      },
    ),
    Option.isSome(chosen) &&
      setting.value !== null &&
      QuestionField(
        h,
        words,
        fields,
        {
          path: setting.path,
          value: questionOf(chosen.value, setting.value.value),
          set: (question) =>
            setting.set({
              fieldId: chosen.value.id,
              value: question._tag === "Secret" ? "" : question.value,
            }),
        },
        { ...chosen.value, required: "never" },
      ),
  );
};

const isSharing = Schema.is(Schema.Literals(["InTurn", "FewestOpen"]));

/** To whom a ticket is given, as one choice among all. */
const takerOf = (assignment: typeof TicketAction.Encoded.assignment) =>
  assignment === null ? null : assignment._tag === "Person" ? assignment.adminId : assignment._tag;

const takersIn = ({ texts }: Told, colleagues: Choices["colleagues"]) => {
  const { actions: own, tickets } = texts.support;
  return [
    ...colleaguesIn(colleagues, null, tickets.me),
    { value: "InTurn", label: own.inTurn },
    { value: "FewestOpen", label: own.fewestOpen },
  ];
};

export const ActionFields = <M, Whole extends object>(
  h: Html.H<M>,
  told: Told,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<typeof TicketAction.Encoded, Whole>,
  { colleagues, departments, placeholders, statuses }: Choices,
  /** The department that the ticket is in before, if that is one. */
  before: string | null,
) => {
  const { texts, words } = told;
  const fields = Fields.of(h, words, form);
  const { actions: own, tickets } = texts.support;
  const { vocabulary } = words.messages;
  const none = own.unchanged;
  const note = Form.at(cell, "note");
  const answer = Form.at(cell, "answer");
  const assignment = Form.at(cell, "assignment");
  const pinned = Form.at(cell, "pinned");
  const settable = settableIn(departments, cell.value.departmentId ?? before);
  return h.div.class("stack").children(
    fields.optionalSelect(Form.at(cell, "status"), {
      label: tickets.state,
      none,
      options: statusesIn(words, statuses),
    }),
    fields.optionalSelect(
      {
        ...Form.at(cell, "departmentId"),
        // Another department has other fields.
        set: (departmentId) => cell.set({ ...cell.value, departmentId, field: null }),
      },
      { label: tickets.department, none, options: departmentsIn(words, departments) },
    ),
    fields.optionalSelect(Form.at(cell, "priority"), {
      label: texts.support.newTicket.priority,
      none,
      options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
    }),
    fields.optionalSelect<string>(
      {
        path: assignment.path,
        value: takerOf(assignment.value),
        set: (taker) =>
          assignment.set(
            taker === null ? null : isSharing(taker) ? { _tag: taker } : { _tag: "Person", adminId: taker },
          ),
      },
      { label: tickets.assignee, none, options: takersIn(told, colleagues) },
    ),
    fields.optionalSelect<"pinned" | "unpinned">(
      {
        path: pinned.path,
        value: pinned.value === null ? null : pinned.value ? "pinned" : "unpinned",
        set: (chosen) => pinned.set(chosen === null ? null : chosen === "pinned"),
      },
      {
        label: own.pin,
        none,
        options: [
          { value: "pinned", label: own.pinned },
          { value: "unpinned", label: own.unpinned },
        ],
      },
    ),
    Array.isReadonlyArrayNonEmpty(settable)
      ? SettingFields(h, told, fields, Form.at(cell, "field"), settable)
      : h.p
          .class("small faint")
          .children((cell.value.departmentId ?? before) === null ? own.fieldsOfOne : own.noFields),
    fields.writing(note, { label: own.note, rows: 2, isOwn: true }),
    fields.writing(answer, {
      label: own.answer,
      hint: own.answerHint,
      rows: 4,
      isOwn: true,
      ready: [placeholdersIn(words, texts, placeholders)],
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

/** What a field is set to, as people read it. */
const settingText = (
  { texts, words }: Told,
  departments: Choices["departments"],
  { fieldId, value }: FieldSetting,
): readonly [name: string, value: string] | undefined =>
  pipe(
    Array.flatMap(departments, ({ fields }) => fields),
    Array.findFirst(({ id }) => id === fieldId),
    Option.map((field): readonly [string, string] => [
      words.translate(field.name),
      value === false
        ? words.messages.common.no
        : keptText(words, { ...field, value }) || texts.support.actions.emptied,
    ]),
    Option.getOrUndefined,
  );

/** What happens to a ticket, part by part. */
export const Doings = <M>(
  h: Html.H<M>,
  told: Told,
  { answer, assignment, departmentId, field, note, pinned, priority, status, tags }: TicketAction,
  { colleagues, departments, statuses }: Choices,
) => {
  const { texts, words } = told;
  const { actions: own, newTicket, tickets } = texts.support;
  const setting = field === null ? undefined : settingText(told, departments, field);
  return Facts(h, [
    [tickets.state, labelOf(statusesIn(words, statuses), status)],
    [tickets.department, labelOf(departmentsIn(words, departments), departmentId)],
    [newTicket.priority, priority === null ? null : words.messages.vocabulary.priority[priority]],
    [tickets.assignee, labelOf<string>(takersIn(told, colleagues), takerOf(assignment))],
    [tickets.tag, Array.isReadonlyArrayNonEmpty(tags) ? words.format.list(tags) : null],
    [own.pin, pinned === null ? null : pinned ? own.pinned : own.unpinned],
    [setting?.[0] ?? own.field, setting?.[1] ?? null],
    [own.note, beginningOf(note, 80)],
    [own.answer, beginningOf(answer, 80)],
  ]);
};
