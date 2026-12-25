/** What a rule or a plan does with a ticket: the fields to choose it, and how it is told. */
import { Array, Equal, Option, pipe, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { keptText, QuestionField } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { type FieldSetting, noAction, type TicketAction } from "#domain/Automation";
import { questionOf } from "#domain/CustomFields";
import { beginningOf } from "#domain/Markdown";
import { askedBy, type DepartmentField } from "#domain/Support";
import { Priority } from "#domain/Vocabulary";

import type { Told } from "./Conditions.ts";
import { type Choices, colleaguesIn, departmentsIn, placeholdersIn, statusesIn } from "./Desk.ts";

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

/** A choice of one. Where it can stay as it is, that is one of the choices. */
interface Chosen<A> {
  readonly label: string;
  readonly options: ReadonlyArray<{ readonly value: A; readonly label: string }>;
}

/**
 * What can be done with a ticket, each with the field that says it. A plan shows all of them, and what is left alone
 * there is unchanged. A rule shows those that somebody has added.
 */
const controls = <M, Whole extends object>(
  h: Html.H<M>,
  told: Told,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<typeof TicketAction.Encoded, Whole>,
  { colleagues, departments, placeholders, statuses }: Choices,
  { before, isAll }: { readonly before: string | null; readonly isAll: boolean },
) => {
  const { texts, words } = told;
  const fields = Fields.of(h, words, form);
  const { actions: own, tickets } = texts.support;
  const { vocabulary } = words.messages;
  const select = <A extends string>({ path, set, value }: Form.Cell<A | null, Whole>, { label, options }: Chosen<A>) =>
    isAll
      ? fields.optionalSelect({ path, value, set }, { label, options, none: own.unchanged })
      : fields.select<A | "">(
          { path, value: value ?? "", set: (chosen) => set(chosen === "" ? null : chosen) },
          { label, options },
        );
  const assignment = Form.at(cell, "assignment");
  const pinned = Form.at(cell, "pinned");
  const settable = settableIn(departments, cell.value.departmentId ?? before);
  return {
    status: () => select(Form.at(cell, "status"), { label: tickets.state, options: statusesIn(words, statuses) }),
    departmentId: () =>
      select(
        {
          ...Form.at(cell, "departmentId"),
          // Another department has other fields.
          set: (departmentId) => cell.set({ ...cell.value, departmentId, field: null }),
        },
        { label: tickets.department, options: departmentsIn(words, departments) },
      ),
    priority: () =>
      select(Form.at(cell, "priority"), {
        label: texts.support.newTicket.priority,
        options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
      }),
    assignment: () =>
      select<string>(
        {
          path: assignment.path,
          value: takerOf(assignment.value),
          set: (taker) =>
            assignment.set(
              taker === null ? null : isSharing(taker) ? { _tag: taker } : { _tag: "Person", adminId: taker },
            ),
        },
        { label: tickets.assignee, options: takersIn(told, colleagues) },
      ),
    tags: () => fields.names(Form.at(cell, "tags"), { label: tickets.tag }),
    pinned: () =>
      select<"pinned" | "unpinned">(
        {
          path: pinned.path,
          value: pinned.value === null ? null : pinned.value ? "pinned" : "unpinned",
          set: (chosen) => pinned.set(chosen === null ? null : chosen === "pinned"),
        },
        {
          label: own.pin,
          options: [
            { value: "pinned", label: own.pinned },
            { value: "unpinned", label: own.unpinned },
          ],
        },
      ),
    field: () => SettingFields(h, told, fields, Form.at(cell, "field"), settable),
    note: () => fields.writing(Form.at(cell, "note"), { label: own.note, rows: 2, isOwn: true }),
    answer: () =>
      fields.writing(Form.at(cell, "answer"), {
        label: own.answer,
        rows: 4,
        isOwn: true,
        ready: [placeholdersIn(words, texts, placeholders)],
      }),
  } satisfies Readonly<Record<keyof TicketAction, () => unknown>>;
};

export const ActionFields = <M, Whole extends object>(
  h: Html.H<M>,
  told: Told,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<typeof TicketAction.Encoded, Whole>,
  offered: Choices,
  /** The department that the ticket is in before, if that is one. */
  before: string | null,
) => {
  const fields = controls(h, told, form, cell, offered, { before, isAll: true });
  const isSettable = Array.isReadonlyArrayNonEmpty(settableIn(offered.departments, cell.value.departmentId ?? before));
  return h.div
    .class("stack")
    .children(
      fields.status(),
      fields.departmentId(),
      fields.priority(),
      fields.assignment(),
      fields.tags(),
      fields.pinned(),
      isSettable && fields.field(),
      fields.note(),
      fields.answer(),
    );
};

/** What a rule can do: anything that a plan can, and tell people. */
export const Deed = Schema.Literals([...Struct.keys(noAction), "tells"]);
export type Deed = typeof Deed.Type;

/** What a rule does as a form holds it, with the rows that somebody has opened for it. */
interface Doing {
  readonly does: typeof TicketAction.Encoded;
  readonly tells: { readonly adminIds: ReadonlyArray<string>; readonly department: boolean };
  readonly shown: ReadonlyArray<Deed>;
}

const noTelling: Doing["tells"] = { adminIds: [], department: false };

/** What each part of a rule does at first, once somebody has added it. What is written begins empty. */
const begun = (
  { departments, statuses }: Choices,
  settable: ReadonlyArray<DepartmentField>,
): Partial<typeof TicketAction.Encoded> => ({
  status: statuses[0]?.id ?? null,
  departmentId: departments[0]?.id ?? null,
  priority: "high",
  assignment: { _tag: "InTurn" },
  pinned: true,
  field: Option.getOrNull(
    Option.map(Array.head(settable), (field) => ({ fieldId: field.id, value: firstValue(field) })),
  ),
});

/** All who can be told, with the whole department before them. */
const wholeDepartment = "department";

/** What a rule does, one thing in each row, with a button that adds another. */
export const DeedRows = <M, Whole extends Doing>(
  h: Html.H<M>,
  told: Told,
  form: Fields.Parts<Whole>,
  offered: Choices,
  before: string | null,
  /** The same form with something else in it. */
  change: (next: Doing) => Whole,
) => {
  const { texts, words } = told;
  const { actions, newTicket, rules: own, tickets } = texts.support;
  const { does, shown, tells } = form.whole.value;
  const fields = Fields.of(h, words, form);
  const cell: Form.Cell<typeof TicketAction.Encoded, Whole> = {
    path: "does",
    value: does,
    // The row of a field goes with the department that has it.
    set: (next) =>
      change({
        does: next,
        tells,
        shown: next.field === null && does.field !== null ? Array.filter(shown, (deed) => deed !== "field") : shown,
      }),
  };
  const settable = settableIn(offered.departments, does.departmentId ?? before);
  const doing = controls(h, told, form, cell, offered, { before, isAll: false });
  const names: Readonly<Record<Deed, string>> = {
    departmentId: tickets.department,
    status: tickets.state,
    priority: newTicket.priority,
    assignment: tickets.assignee,
    tags: tickets.tag,
    pinned: actions.pin,
    note: actions.note,
    answer: actions.answer,
    field: actions.field,
    tells: own.tells,
  };
  const free = Array.filter(
    Deed.literals,
    (deed) => !Array.contains(shown, deed) && (deed !== "field" || Array.isReadonlyArrayNonEmpty(settable)),
  );
  const beginnings = begun(offered, settable);

  /** The same without what one of them does. */
  const without = (deed: Deed, others: ReadonlyArray<Deed>): Doing =>
    deed === "tells"
      ? { does, tells: noTelling, shown: others }
      : { does: { ...does, [deed]: noAction[deed] }, tells, shown: others };
  const beginning = (now: Doing, deed: Deed): Doing =>
    deed === "tells"
      ? { ...now, tells: { adminIds: [], department: true } }
      : { ...now, does: { ...now.does, ...Struct.pick(beginnings, deed in beginnings ? [deed] : []) } };

  const people = [
    { value: wholeDepartment, label: own.tellsDepartment },
    ...colleaguesIn(offered.colleagues, null, tickets.me),
  ];
  const telling = () =>
    fields.several(
      {
        path: "tells",
        value: [...(tells.department ? [wholeDepartment] : []), ...tells.adminIds],
        set: (chosen) =>
          change({
            does,
            shown,
            tells: {
              department: Array.contains(chosen, wholeDepartment),
              adminIds: Array.filter(chosen, (each) => each !== wholeDepartment),
            },
          }),
      },
      { label: own.value, options: people },
    );
  const rows: Form.Cell<ReadonlyArray<Deed>, Whole> = {
    path: "shown",
    value: shown,
    set: (next) => change({ does, tells, shown: next }),
  };
  return fields.group(
    rows.path,
    { label: own.does },
    ...Array.map(shown, (deed, index) =>
      h.div
        .key(deed)
        .class("entry")
        .children(
          h.div.class("condition condition-pair entry-fields").children(
            fields.select<Deed>(
              {
                path: `${rows.path}.${index}`,
                value: deed,
                set: (next) =>
                  change(
                    beginning(
                      without(
                        deed,
                        Array.map(shown, (each) => (each === deed ? next : each)),
                      ),
                      next,
                    ),
                  ),
              },
              {
                label: own.does,
                options: Array.map(
                  Array.filter(Deed.literals, (each) => each === deed || Array.contains(free, each)),
                  (value) => ({ value, label: names[value] }),
                ),
              },
            ),
            h.div
              .class((deed === "note" || deed === "answer") && "condition-wide")
              .children(deed === "tells" ? telling() : doing[deed]()),
          ),
          h.div.class("entry-changes").children(
            fields.changesBeside(
              "delete",
              words.messages.common.takeOut,
              change(
                without(
                  deed,
                  Array.filter(shown, (each) => each !== deed),
                ),
              ),
            ),
          ),
        ),
    ),
    Option.match(Array.head(free), {
      onNone: () => null,
      onSome: (next) =>
        h.div(fields.changes(own.addAction, change(beginning({ does, tells, shown: [...shown, next] }, next)), "add")),
    }),
  );
};

/** What a rule does already, whose rows a form shows from the beginning. */
export const deedsOf = ({ does, tells }: Pick<Doing, "does" | "tells">): ReadonlyArray<Deed> =>
  Array.filter(Deed.literals, (deed) =>
    deed === "tells"
      ? tells.department || Array.isReadonlyArrayNonEmpty(tells.adminIds)
      : !Equal.equals(does[deed], noAction[deed]),
  );

const labelOf = <A extends string>(
  options: ReadonlyArray<{ readonly value: A; readonly label: string }>,
  value: A | null,
) =>
  Option.match(
    Array.findFirst(options, (option) => option.value === value),
    { onNone: () => null, onSome: ({ label }) => label },
  );

/** What there is of some things, each in a line. */
const Lines = <M>(h: Html.H<M>, lines: ReadonlyArray<readonly [name: string, value: string | null]>) =>
  h.ul
    .class("rule-lines")
    .children(
      ...Array.flatMap(lines, ([name, value]) =>
        value === null || value === ""
          ? []
          : [h.li.key(name).children(h.span.class("faint").children(name), " ", value)],
      ),
    );

/** What a field is set to, as people read it. */
const settingText = (
  { texts, words }: Told,
  departments: Choices["departments"],
  { fieldId, value }: typeof FieldSetting.Encoded,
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

/** What happens to a ticket, part by part, and who is told of it by a rule. */
export const Doings = <M>(
  h: Html.H<M>,
  told: Told,
  { does, tells = noTelling }: Pick<Doing, "does"> & Partial<Pick<Doing, "tells">>,
  { colleagues, departments, statuses }: Choices,
) => {
  const { texts, words } = told;
  const { answer, assignment, departmentId, field, note, pinned, priority, status, tags } = does;
  const { actions: own, newTicket, rules, tickets } = texts.support;
  const setting = field === null ? undefined : settingText(told, departments, field);
  const named = Array.filter(colleagues, ({ id }) => Array.contains(tells.adminIds, id));
  return Lines(h, [
    [tickets.state, labelOf(statusesIn(words, statuses), status)],
    [tickets.department, labelOf(departmentsIn(words, departments), departmentId)],
    [newTicket.priority, priority === null ? null : words.messages.vocabulary.priority[priority]],
    [tickets.assignee, labelOf<string>(takersIn(told, colleagues), takerOf(assignment))],
    [tickets.tag, Array.isReadonlyArrayNonEmpty(tags) ? words.format.list(tags) : null],
    [own.pin, pinned === null ? null : pinned ? own.pinned : own.unpinned],
    [setting?.[0] ?? own.field, setting?.[1] ?? null],
    [own.note, beginningOf(note, 80)],
    [own.answer, beginningOf(answer, 80)],
    [
      rules.tells,
      words.format.list([
        ...(tells.department ? [rules.tellsDepartment] : []),
        ...Array.map(named, ({ name }) => name),
      ]),
    ],
  ]);
};
