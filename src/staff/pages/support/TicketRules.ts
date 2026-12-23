/** What wsctl does with tickets that are left waiting. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { noAction } from "#domain/Automation";
import { TicketRuleId } from "#domain/Ids";
import type { TicketCondition } from "#domain/TicketConditions";
import { TicketRuleInput } from "#domain/TicketRules";
import { Priority } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ActionFields, Doings } from "./Actions.ts";
import { type Choices, choices, choicesLayer, colleaguesIn, departmentsIn, statusesIn } from "./Desk.ts";

class ListRules extends UiHttpApi.QueryService<ListRules>()("staff/ListRules", {
  ...queries,
  group: "desk",
  endpoint: "rules",
}) {}
class AddRule extends UiHttpApi.CommandService<AddRule>()("staff/AddRule", {
  ...commands,
  group: "desk",
  endpoint: "addRule",
}) {}
class EditRule extends UiHttpApi.CommandService<EditRule>()("staff/EditRule", {
  ...commands,
  group: "desk",
  endpoint: "editRule",
}) {}
class RemoveRule extends UiHttpApi.CommandService<RemoveRule>()("staff/RemoveRule", {
  ...commands,
  group: "desk",
  endpoint: "removeRule",
}) {}

const AddForm = Form.make("AddForm", {
  input: TicketRuleInput,
  command: AddRule,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", TicketRuleId, {
  input: TicketRuleInput,
  command: EditRule,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(TicketRuleInput);

const RemoveButton = Action.make("RemoveButton", TicketRuleId, {
  command: RemoveRule,
  args: (id) => ({ params: { id } }),
});

const blank: typeof TicketRuleInput.Encoded = {
  name: "",
  enabled: true,
  conditions: { needs: "all", of: [{ _tag: "Silence", isNot: false, minutes: 240, inWorkTime: false }] },
  does: noAction,
  tells: { adminIds: [], department: false },
};

type Condition = typeof TicketCondition.Encoded;
type Kind = "Department" | "Priority" | "Silence" | "Status";

const isKind =
  <K extends Kind>(kind: K) =>
  (condition: Condition): condition is Extract<Condition, { readonly _tag: K }> =>
    condition._tag === kind && !condition.isNot;

/** What a rule asks for in one way. */
const askedIn = <K extends Kind>(conditions: ReadonlyArray<Condition>, kind: K) =>
  Option.getOrUndefined(Array.findFirst(conditions, isKind(kind)));

/** The conditions with another one of a kind, or without any. Those that this page does not show stay. */
const asking = (conditions: ReadonlyArray<Condition>, kind: Kind, condition: Condition | null) => [
  ...Array.filter(conditions, (each) => !isKind(kind)(each)),
  ...Array.fromNullishOr(condition),
];

/** The only department that a rule asks for. */
const departmentOf = (conditions: ReadonlyArray<Condition>) => {
  const departments = askedIn(conditions, "Department")?.departments ?? [];
  return departments.length === 1 ? Option.getOrNull(Array.head(departments)) : null;
};

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { TicketRules: address } = Router.navigable(StaffRoute);

export const TicketRules = Html.component({
  name: "TicketRules",
  props: Schema.Struct({ route: StaffRoute.subset(["TicketRules"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { rules: { query: ListRules, args: () => ({}) }, ...choices },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { rules: own, tickets } = texts.support;
      const { colleagues, departments, placeholders, rules: rulesNow, statuses } = h.queries;

      const namesOf = <A extends string>(
        options: ReadonlyArray<{ readonly value: A; readonly label: string }>,
        chosen: ReadonlyArray<A>,
      ) =>
        words.format.list(
          Array.map(
            Array.filter(options, ({ value }) => Array.contains(chosen, value)),
            ({ label }) => label,
          ),
        );
      const priorities = Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] }));

      const inputs = (form: Fields.Parts<typeof TicketRuleInput.Encoded>, offered: Choices) => {
        const fields = Fields.of(h, words, form);
        const conditions = fields.cell("conditions");
        const of = Form.at(conditions, "of");
        const tells = fields.cell("tells");
        const isNot = false;
        return fields.form(
          fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint }),
          fields.checkbox(fields.cell("enabled"), { label: own.enabled }),
          h.h3(own.when),
          fields.optionalInteger(
            {
              path: of.path,
              value: askedIn(of.value, "Silence")?.minutes ?? null,
              set: (minutes) =>
                of.set(
                  asking(
                    of.value,
                    "Silence",
                    minutes === null ? null : { _tag: "Silence", isNot, minutes, inWorkTime: false },
                  ),
                ),
            },
            { label: own.silent, unit: own.minutes },
          ),
          fields.checks(
            {
              path: of.path,
              value: askedIn(of.value, "Department")?.departments ?? [],
              // The field that a rule sets is one of its only department, unless it moves the tickets elsewhere.
              set: (chosen) => {
                const { does, ...rule } = form.whole.value;
                const field = does.departmentId === null ? null : does.field;
                const condition = Array.isReadonlyArrayNonEmpty(chosen)
                  ? ({ _tag: "Department", isNot, departments: chosen } as const)
                  : null;
                return {
                  ...rule,
                  conditions: { ...conditions.value, of: asking(of.value, "Department", condition) },
                  does: { ...does, field },
                };
              },
            },
            {
              label: own.departments,
              hint: own.every,
              options: departmentsIn(words, offered.departments),
            },
          ),
          fields.checks(
            {
              path: of.path,
              value: askedIn(of.value, "Status")?.ticketStatuses ?? [],
              set: (chosen) =>
                of.set(
                  asking(
                    of.value,
                    "Status",
                    Array.isReadonlyArrayNonEmpty(chosen) ? { _tag: "Status", isNot, ticketStatuses: chosen } : null,
                  ),
                ),
            },
            { label: own.statuses, hint: own.everyOpen, options: statusesIn(words, offered.statuses) },
          ),
          fields.checks(
            {
              path: of.path,
              value: askedIn(of.value, "Priority")?.priorities ?? [],
              set: (chosen) =>
                of.set(
                  asking(
                    of.value,
                    "Priority",
                    Array.isReadonlyArrayNonEmpty(chosen) ? { _tag: "Priority", isNot, priorities: chosen } : null,
                  ),
                ),
            },
            { label: own.priorities, hint: own.every, options: priorities },
          ),
          h.h3(own.does),
          ActionFields(h, h.reads, form, fields.cell("does"), offered, departmentOf(of.value)),
          h.h3(own.tells),
          fields.checkbox(Form.at(tells, "department"), { label: own.tellsDepartment }),
          fields.checks(Form.at(tells, "adminIds"), {
            label: own.tellsAdmins,
            options: colleaguesIn(offered.colleagues, null, tickets.me),
          }),
          fields.finish(common.save, StaffRoute.TicketRules.href()),
        );
      };

      const add = {
        label: own.add,
        href: StaffRoute.TicketRules.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.TicketRules },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro),
            Loaded(
              h,
              words,
              AsyncResult.all({ rules: rulesNow, colleagues, departments, statuses, placeholders }),
              ({ rules, ...offered }) =>
                h.div.class("stack").children(
                  Editing(h, h.props.route.search.edit, rules, {
                    adding: {
                      title: own.add,
                      form: () =>
                        AddForm(h, {
                          props: { subject: null, initial: blank },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(form, offered),
                        }),
                    },
                    changing: {
                      title: own.edit,
                      form: (rule) =>
                        EditForm(h, {
                          props: { subject: rule.id, initial: filled(rule) },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(form, offered),
                        }),
                    },
                  }),
                  Table(h, words, {
                    rows: rules,
                    key: ({ id }) => id,
                    empty: { add },
                    columns: [
                      {
                        name: own.name,
                        cell: ({ id, name }) =>
                          h.a.attr("href", StaffRoute.TicketRules.href({ search: { edit: id } })).children(name),
                      },
                      {
                        name: own.when,
                        needsName: true,
                        cell: ({ conditions: { of } }) => {
                          const silence = askedIn(of, "Silence");
                          return Facts(h, [
                            [own.silent, silence === undefined ? null : words.format.minutes(silence.minutes)],
                            [
                              own.departments,
                              namesOf(
                                departmentsIn(words, offered.departments),
                                askedIn(of, "Department")?.departments ?? [],
                              ),
                            ],
                            [
                              own.statuses,
                              namesOf(statusesIn(words, offered.statuses), askedIn(of, "Status")?.ticketStatuses ?? []),
                            ],
                            [own.priorities, namesOf(priorities, askedIn(of, "Priority")?.priorities ?? [])],
                          ]);
                        },
                      },
                      { name: own.does, needsName: true, cell: ({ does }) => Doings(h, h.reads, does, offered) },
                      {
                        name: own.tells,
                        needsName: true,
                        cell: ({ tells }) =>
                          words.format.list([
                            ...(tells.department ? [own.tellsDepartment] : []),
                            ...Array.map(
                              Array.filter(offered.colleagues, ({ id }) => Array.contains(tells.adminIds, id)),
                              ({ name }) => name,
                            ),
                          ]),
                      },
                      {
                        name: null,
                        cell: ({ id, name }) =>
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question(name), consequence: own.consequence },
                            },
                          }),
                      },
                    ],
                  }),
                ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListRules.layer, choicesLayer, AddRule.layer, EditRule.layer, RemoveRule.layer]));
