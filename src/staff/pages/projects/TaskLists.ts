/** Lists of tasks that a project can begin with or take later, each due some days after it was taken. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { TaskListId } from "#domain/Ids";
import { TaskListInput } from "#domain/Projects";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListTaskLists } from "./Queries.ts";

const of = { ...commands, group: "projectSetup" } as const;

class AddList extends UiHttpApi.CommandService<AddList>()("staff/AddTaskList", { ...of, endpoint: "addTaskList" }) {}
class EditList extends UiHttpApi.CommandService<EditList>()("staff/EditTaskList", {
  ...of,
  endpoint: "editTaskList",
}) {}
class RemoveList extends UiHttpApi.CommandService<RemoveList>()("staff/RemoveTaskList", {
  ...of,
  endpoint: "removeTaskList",
}) {}

const AddForm = Form.make("AddTaskListForm", {
  input: TaskListInput,
  command: AddList,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditTaskListForm", TaskListId, {
  input: TaskListInput,
  command: EditList,
  args: (payload, id) => ({ params: { id }, payload }),
});
const RemoveButton = Action.make("RemoveTaskListButton", TaskListId, {
  command: RemoveList,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { TaskLists: address } = Router.navigable(StaffRoute);
const back = StaffRoute.TaskLists.href();

export const TaskLists = Html.component({
  name: "TaskLists",
  props: Schema.Struct({ route: StaffRoute.subset(["TaskLists"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { lists: { query: ListTaskLists, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { lists: own } = texts.projects;
      const { edit } = h.props.route.search;

      const inputs = (form: Fields.Parts<typeof TaskListInput.Encoded>) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.text(fields.cell("name"), { label: own.name }),
          fields.entries(fields.cell("tasks"), {
            label: own.tasks,
            hint: own.tasksHint,
            add: own.addTask,
            blank: { title: "", days: null },
            isOrdered: true,
            entry: (task) =>
              h.div
                .class("columns")
                .children(
                  fields.text(Form.at(task, "title"), { label: words.messages.common.project.task }),
                  fields.optionalInteger(Form.at(task, "days"), { label: own.days, hint: own.daysHint }),
                ),
          }),
          fields.finish(common.save, back),
        );
      };

      const add = {
        label: own.add,
        href: StaffRoute.TaskLists.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.TaskLists },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro),
            Loaded(h, words, h.queries.lists, (lists) =>
              h.div.class("stack").children(
                Editing(h, edit, lists, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: "", tasks: [{ title: "", days: null }] } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (list) =>
                      EditForm(h, {
                        props: { subject: list.id, initial: { name: list.name, tasks: list.tasks } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: lists,
                  key: ({ id }) => id,
                  empty: { text: own.empty, add: null },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.TaskLists.href({ search: { edit: id } })).children(name),
                    },
                    {
                      name: own.tasks,
                      cell: ({ tasks }) =>
                        h.span.class("faint").children(words.format.list(Array.map(tasks, ({ title }) => title))),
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
                            doubt: { question: own.removeQuestion(name), consequence: own.removeConsequence },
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
  .pipe(Component.provide([ListTaskLists.layer, AddList.layer, EditList.layer, RemoveList.layer]));
