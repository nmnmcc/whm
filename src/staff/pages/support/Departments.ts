/** Whom customers and guests can write to. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { DepartmentId } from "#domain/Ids";
import { DepartmentInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListDepartments } from "./Desk.ts";

class AddDepartment extends UiHttpApi.CommandService<AddDepartment>()("staff/AddDepartment", {
  ...commands,
  group: "desk",
  endpoint: "addDepartment",
}) {}
class EditDepartment extends UiHttpApi.CommandService<EditDepartment>()("staff/EditDepartment", {
  ...commands,
  group: "desk",
  endpoint: "editDepartment",
}) {}
class RemoveDepartment extends UiHttpApi.CommandService<RemoveDepartment>()("staff/RemoveDepartment", {
  ...commands,
  group: "desk",
  endpoint: "removeDepartment",
}) {}

const AddForm = Form.make("AddForm", {
  input: DepartmentInput,
  command: AddDepartment,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", DepartmentId, {
  input: DepartmentInput,
  command: EditDepartment,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(DepartmentInput);

const RemoveButton = Action.make("RemoveButton", DepartmentId, {
  command: RemoveDepartment,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Departments: address } = Router.navigable(StaffRoute);

export const Departments = Html.component({
  name: "Departments",
  props: Schema.Struct({ route: StaffRoute.subset(["Departments"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { departments: { query: ListDepartments, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { departments: own } = texts.support;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof DepartmentInput.Encoded>) =>
        fields.form(
          fields.translated(fields.cell("name"), { label: own.name }),
          fields.translated(fields.cell("description"), {
            label: own.description,
            hint: own.descriptionHint,
            rows: 2,
          }),
          fields.optionalText(fields.cell("email"), { label: own.email, hint: own.emailHint, type: "email" }),
          fields.checkbox(fields.cell("customersOnly"), { label: own.customersOnly, hint: own.customersOnlyHint }),
          fields.checkbox(fields.cell("hidden"), { label: own.hidden, hint: own.hiddenHint }),
          fields.integer(fields.cell("position"), { label: own.position, hint: own.positionHint }),
          fields.finish(common.save, StaffRoute.Departments.href()),
        );

      return Page(h, {
        props: { title: texts.titles.Departments },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.Departments.href({ search: { edit: "new" } }),
            }),
            Loaded(h, words, h.queries.departments, (departments) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, departments, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: {
                            name: {},
                            description: {},
                            email: null,
                            customersOnly: false,
                            hidden: false,
                            position: 0,
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (department) =>
                      EditForm(h, {
                        props: { subject: department.id, initial: filled(department) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: departments,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: own.name,
                      cell: ({ id, name }) =>
                        h.a
                          .attr("href", StaffRoute.Departments.href({ search: { edit: id } }))
                          .children(words.translate(name)),
                    },
                    { name: own.email, cell: ({ email }) => email },
                    {
                      name: own.staff,
                      needsName: true,
                      cell: ({ staff }) => words.format.list(Array.map(staff, ({ name }) => name)),
                    },
                    {
                      name: own.state,
                      cell: ({ customersOnly, hidden }) =>
                        hidden
                          ? Badge(h, "quiet", own.hidden)
                          : customersOnly
                            ? Badge(h, "warn", own.customersOnly)
                            : Badge(h, "good", own.public),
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
                            doubt: { question: own.question(words.translate(name)), consequence: own.consequence },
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
  .pipe(Component.provide([ListDepartments.layer, AddDepartment.layer, EditDepartment.layer, RemoveDepartment.layer]));
