/** What staff do with several things that wait at once: they say who does them, and until when. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { Refusals } from "#domain/Several";
import { Assigning, Planning, type QueueRefusals, Reference } from "#domain/Workbench";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListAssignees } from "../planning/Assignees.ts";

class AssignWork extends UiHttpApi.CommandService<AssignWork>()("staff/AssignWork", {
  ...commands,
  group: "planning",
  endpoint: "assignWork",
}) {}
class ScheduleWork extends UiHttpApi.CommandService<ScheduleWork>()("staff/ScheduleWork", {
  ...commands,
  group: "planning",
  endpoint: "scheduleWork",
}) {}

const Entries = Schema.NonEmptyArray(Reference);

const AssignForm = Form.about("AssignForm", Entries, {
  input: Schema.Struct({ assigneeId: Assigning.fields.assigneeId }),
  command: AssignWork,
  args: (assigning, entries) => ({ payload: { entries, ...assigning } }),
});
const PlanForm = Form.about("PlanForm", Entries, {
  input: Schema.Struct({ dueOn: Planning.fields.dueOn }),
  command: ScheduleWork,
  args: (planning, entries) => ({ payload: { entries, ...planning } }),
});

const Message = UiSchema.TaggedEnum({ Sent: { refused: Refusals(Schema.String) } });

/** The list knows its rows by their IDs alone. */
const inList = (refused: typeof QueueRefusals.Type) =>
  Array.map(refused, ({ id: { id }, ...refusal }) => ({ id, ...refusal }));

export const QueueActions = Html.component({
  name: "QueueActions",
  props: Schema.Struct({ route: StaffRoute.subset(["Queue"]), chosen: Entries }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    colleagues: {
      query: ListAssignees,
      args: ({ props: { chosen, route } }) => {
        if (route.search.form !== "assign") return undefined;
        const [{ kind }] = chosen;
        // Whoever may not have some of several kinds is refused for these alone.
        return { query: Array.every(chosen, (one) => one.kind === kind) ? { kind } : {} };
      },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Sent: ($, { refused }) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused })),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { save } = words.messages.common;
      const { chosen: subject, route } = h.props;
      const { queue: own } = texts.overview;
      const { todos } = texts.planning;
      const { form: open } = route.search;
      const back = StaffRoute.Queue.href({ search: Struct.omit(route.search, ["form"]) });
      const onEmit = {
        Sent: ({ result }: { readonly result: typeof QueueRefusals.Type }) => Message.Sent({ refused: inList(result) }),
      };
      const form = {
        assign: () =>
          Loaded(h, words, h.queries.colleagues, (colleagues) =>
            AssignForm(h, {
              props: { subject, initial: { assigneeId: null }, success: null },
              onEmit,
              view: (within) => {
                const fields = Fields.of(h, words, within);
                return fields.form(
                  fields.optionalSelect(fields.cell("assigneeId"), {
                    label: todos.assignee,
                    none: todos.nobody,
                    options: Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
                  }),
                  fields.finish(save, back),
                );
              },
            }),
          ),
        plan: () =>
          PlanForm(h, {
            props: { subject, initial: { dueOn: words.today }, success: null },
            onEmit,
            view: (within) => {
              const fields = Fields.of(h, words, within);
              return fields.form(
                h.p(own.planHint),
                fields.optionalDay(fields.cell("dueOn"), { label: todos.dueOn }),
                fields.finish(save, back),
              );
            },
          }),
      };
      const opening = (name: keyof typeof form) =>
        LinkButton(h, {
          label: own[name],
          look: "text",
          href: StaffRoute.Queue.href({ search: { ...route.search, form: name } }),
        }).key(name);
      return h.div.class("as-is").children(
        opening("assign"),
        opening("plan"),
        Front(h, {
          props: { name: "form", title: open === undefined ? null : own[open] },
          slots: { form: open === undefined ? null : form[open]() },
        }),
      );
    },
  })
  .pipe(Component.provide([ListAssignees.layer, AssignWork.layer, ScheduleWork.layer, Close.layer]));
