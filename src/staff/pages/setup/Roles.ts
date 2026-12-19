/** What administrators may do, by their roles. Nobody can give away more than they have. */
import { Array, pipe, Schema } from "effect";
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
import { covers } from "#domain/Access";
import { RoleId } from "#domain/Ids";
import { RoleInput } from "#domain/Staff";
import { Permission } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListRoles } from "./Parts.ts";

const group = "admins";

class AddRole extends UiHttpApi.CommandService<AddRole>()("staff/AddRole", {
  ...commands,
  group,
  endpoint: "addRole",
}) {}
class EditRole extends UiHttpApi.CommandService<EditRole>()("staff/EditRole", {
  ...commands,
  group,
  endpoint: "editRole",
}) {}
class RemoveRole extends UiHttpApi.CommandService<RemoveRole>()("staff/RemoveRole", {
  ...commands,
  group,
  endpoint: "removeRole",
}) {}

const AddForm = Form.make("AddForm", { input: RoleInput, command: AddRole, args: (payload) => ({ payload }) });
const EditForm = Form.about("EditForm", RoleId, {
  input: RoleInput,
  command: EditRole,
  args: (payload, id) => ({ params: { id }, payload }),
});
type Values = typeof RoleInput.Encoded;

const RemoveButton = Action.make("RemoveButton", RoleId, {
  command: RemoveRole,
  args: (id) => ({ params: { id } }),
});

const { Roles: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Roles = Html.component({
  name: "Roles",
  props: Schema.Struct({ route: StaffRoute.subset(["Roles"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { roles: { query: ListRoles, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.roles;
      const { common, vocabulary } = words.messages;
      const mine = visit.session?.permissions ?? [];

      const inputs = (form: Fields.Parts<Values>) => {
        const fields = Fields.of(h, words, form);
        const permissions = fields.cell("permissions");
        const hasAll = Array.contains(permissions.value, "all");
        return fields.form(
          fields.text(fields.cell("name"), { label: setup.name }),
          fields.checks(
            // Whoever may do everything needs nothing else.
            { ...permissions, set: (next) => permissions.set(Array.contains(next, "all") ? ["all"] : next) },
            {
              label: own.permissions,
              options: pipe(
                Permission.literals,
                Array.filter((each) => (each === "all" || !hasAll) && visit.may(each)),
                Array.map((value) => ({
                  value,
                  label: value === "all" ? own.everything : vocabulary.permission[value],
                })),
              ),
            },
          ),
          fields.finish(common.save, StaffRoute.Roles.href()),
        );
      };

      return Page(h, {
        props: { title: titles.Roles },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: own.add, href: StaffRoute.Roles.href({ search: { edit: "new" } }) }),
            Loaded(h, words, h.queries.roles, (roles) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, roles, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: "", permissions: [] } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: ({ id, name, permissions }) =>
                      covers(mine, permissions)
                        ? EditForm(h, {
                            props: { subject: id, initial: { name, permissions } },
                            onEmit: { Sent: () => Message.Saved() },
                            view: inputs,
                          })
                        : h.p.class("notice").children(setup.beyondYou),
                  },
                }),
                Table(h, words, {
                  rows: roles,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.Roles.href({ search: { edit: id } })).children(name),
                    },
                    {
                      name: own.permissions,
                      cell: ({ permissions }) =>
                        Array.isReadonlyArrayEmpty(permissions)
                          ? own.nothing
                          : h.div
                              .class("row")
                              .children(
                                ...Array.map(permissions, (each) =>
                                  h.span.key(each).class("badge").children(vocabulary.permission[each]),
                                ),
                              ),
                    },
                    {
                      name: null,
                      cell: ({ id, name, permissions }) =>
                        covers(mine, permissions) &&
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "plain",
                            doubt: { question: catalog.question(name), consequence: catalog.consequence },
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
  .pipe(Component.provide([ListRoles.layer, AddRole.layer, EditRole.layer, RemoveRole.layer]));
