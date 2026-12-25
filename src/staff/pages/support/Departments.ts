/** Whom customers and guests can write to. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing, Heading, Removing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { DepartmentId } from "#domain/Ids";
import { DepartmentInput } from "#domain/Support";
import { Closers } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { departmentEffects, Succession } from "../../Succession.ts";
import { Texts } from "../../Texts.ts";
import { departmentsIn, ListDepartments } from "./Desk.ts";

class GetDepartmentUses extends UiHttpApi.QueryService<GetDepartmentUses>()("staff/GetDepartmentUses", {
  ...queries,
  group: "desk",
  endpoint: "departmentUses",
}) {}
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

const RemoveForm = Form.about("RemoveForm", DepartmentId, {
  input: Schema.Struct({ successor: DepartmentId }),
  command: RemoveDepartment,
  needs: "settings.delete",
  args: (query, id) => ({ params: { id }, query }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Departments: address } = Router.navigable(StaffRoute);

export const Departments = Html.component({
  name: "Departments",
  props: Schema.Struct({ route: StaffRoute.subset(["Departments"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    departments: { query: ListDepartments, args: () => ({}) },
    uses: {
      query: GetDepartmentUses,
      args: ({ props: { route } }) => {
        const { remove: id } = route.search;
        return id === undefined ? undefined : { params: { id } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { departments: own } = texts.support;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof DepartmentInput.Encoded>) =>
        fields.form(
          fields.translated(fields.cell("name"), { label: own.name }),
          fields.translated(fields.cell("description"), { label: own.description, rows: 2 }),
          fields.optionalText(fields.cell("email"), { label: own.email, type: "email" }),
          fields.checkbox(fields.cell("opensByMail"), { label: own.opensByMail }),
          fields.checkbox(fields.cell("customersOnly"), { label: own.customersOnly }),
          fields.checkbox(fields.cell("hidden"), { label: own.hidden }),
          fields.checkbox(fields.cell("confirms"), { label: own.confirms }),
          fields.select(fields.cell("closedBy"), {
            label: vocabulary.ticketField.closedBy,
            options: Array.map(Closers.literals, (value) => ({ value, label: vocabulary.closers[value] })),
          }),
          fields.checkbox(fields.cell("asksOpinion"), { label: own.asksOpinion }),
          fields.integer(fields.cell("position"), { label: own.position }),
          fields.finish(common.save, StaffRoute.Departments.href()),
        );

      const add = {
        label: own.add,
        href: StaffRoute.Departments.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.Departments },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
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
                            opensByMail: true,
                            hidden: false,
                            confirms: true,
                            closedBy: "requester",
                            asksOpinion: false,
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
                Removing(h, h.props.route.search.remove, departments, {
                  title: ({ name }) => texts.support.succession.remove(words.translate(name)),
                  form: ({ id }) =>
                    RemoveForm(h, {
                      props: { subject: id, initial: { successor: "" } },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) =>
                        Succession(h, h.reads, form, {
                          options: departmentsIn(
                            words,
                            Array.filter(departments, (other) => other.id !== id),
                          ),
                          effects: Option.match(AsyncResult.value(h.queries.uses), {
                            onNone: Array.empty,
                            onSome: (uses) => departmentEffects(h.reads, uses),
                          }),
                          back: StaffRoute.Departments.href(),
                        }),
                    }),
                }),
                Table(h, words, {
                  rows: departments,
                  key: ({ id }) => id,
                  empty: { add },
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
                      cell: ({ staff }) => words.format.list(Array.map(staff, ({ name }) => name)),
                    },
                    {
                      name: own.state,
                      cell: ({ customersOnly, hidden }) =>
                        hidden
                          ? Status(h, "quiet", own.hidden)
                          : customersOnly
                            ? Status(h, "warn", own.customersOnly)
                            : Status(h, "good", own.public),
                    },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        h.span.class("row").children(
                          h.a
                            .attrs({
                              href: StaffRoute.CustomFields.href({ search: { department: id } }),
                              "aria-label": own.fieldsOf(words.translate(name)),
                            })
                            .children(texts.titles.CustomFields),
                          h.a
                            .attrs({
                              href: StaffRoute.Departments.href({ search: { remove: id } }),
                              "aria-label": texts.support.succession.remove(words.translate(name)),
                            })
                            .children(common.remove),
                        ),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListDepartments.layer,
      GetDepartmentUses.layer,
      AddDepartment.layer,
      EditDepartment.layer,
      RemoveDepartment.layer,
    ]),
  );
