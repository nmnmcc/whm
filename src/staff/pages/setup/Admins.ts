/** The colleagues who use these pages. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages, ZoneField } from "#components/Profile";
import { Status, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { AdminId } from "#domain/Ids";
import { covers, grants, type Permission } from "#domain/Permission";
import { AdminInput, type AdminView, type RoleView } from "#domain/Staff";
import type { DepartmentView } from "#domain/Support";

import { commands, portraitAt } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NoticeFields } from "../profile/Notices.ts";
import { ListDepartments } from "../support/Desk.ts";
import { ListAdmins, ListRoles } from "./Parts.ts";

const group = "admins";

class AddAdmin extends UiHttpApi.CommandService<AddAdmin>()("staff/AddAdmin", {
  ...commands,
  group,
  endpoint: "add",
}) {}
class EditAdmin extends UiHttpApi.CommandService<EditAdmin>()("staff/EditAdmin", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class SendReset extends UiHttpApi.CommandService<SendReset>()("staff/SendReset", {
  ...commands,
  group,
  endpoint: "sendReset",
}) {}

const AddForm = Form.make("AddForm", { input: AdminInput, command: AddAdmin, args: (payload) => ({ payload }) });
const EditForm = Form.about("EditForm", AdminId, {
  input: AdminInput,
  command: EditAdmin,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(AdminInput);
type Values = typeof AdminInput.Encoded;

const args = (id: AdminId) => ({ params: { id } });
const ResetButton = Action.make("ResetButton", AdminId, { command: SendReset, args });

const { Admins: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

interface Choices {
  readonly roles: ReadonlyArray<RoleView>;
  readonly departments: ReadonlyArray<typeof DepartmentView.Type>;
}

export const Admins = Html.component({
  name: "Admins",
  props: Schema.Struct({ route: StaffRoute.subset(["Admins"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    admins: { query: ListAdmins, args: () => ({}) },
    roles: { query: ListRoles, args: () => ({}) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { planning, profile, setup, titles } = texts;
      const own = setup.admins;
      const { common } = words.messages;
      const mine = visit.session?.permissions ?? [];

      const inputs = (form: Fields.Parts<Values>, { departments, roles }: Choices, isNew: boolean) => {
        const fields = Fields.of(h, words, form);
        const { roleId } = form.whole.value;
        const chosen = Array.findFirst(roles, ({ id }) => id === roleId);
        const may = (permission: Permission) =>
          Option.exists(chosen, ({ permissions }) => grants(permissions, permission));
        return fields.form(
          fields.text(fields.cell("name"), { label: profile.own.name }),
          fields.text(fields.cell("email"), {
            label: own.email,
            type: "email",
          }),
          fields.select(fields.cell("roleId"), {
            label: own.role,
            options: pipe(
              roles,
              Array.filter(({ permissions }) => covers(mine, permissions)),
              Array.map(({ id, name }) => ({ value: id, label: name })),
            ),
          }),
          Array.isReadonlyArrayNonEmpty(departments) &&
            fields.checks(fields.cell("departments"), {
              label: own.departments,
              hint: own.departmentsHint,
              options: Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) })),
            }),
          fields.select(fields.cell("language"), { label: profile.own.language, options: languages }),
          ZoneField(h, words, fields, fields.cell("timeZone"), {
            label: profile.own.timeZone,
            none: own.timeZoneNone,
          }),
          fields.group(
            "notices",
            { label: profile.own.notices },
            NoticeFields(h, fields, texts, fields.cell("notices"), may),
          ),
          !isNew && fields.checkbox(fields.cell("disabled"), { label: own.shut }),
          fields.finish(common.save, StaffRoute.Admins.href()),
        );
      };

      const changing = (admin: typeof AdminView.Type, choices: Choices) => {
        const role = Array.findFirst(choices.roles, ({ id }) => id === admin.roleId);
        if (!Option.exists(role, ({ permissions }) => covers(mine, permissions))) {
          return h.p.class("notice").children(setup.beyondYou);
        }
        const { disabled, hasJoined, id, isTwoStep } = admin;
        return h.div.class("stack").children(
          EditForm(h, {
            props: {
              subject: id,
              initial: filled(
                Struct.pick(admin, [
                  "name",
                  "email",
                  "language",
                  "timeZone",
                  "roleId",
                  "departments",
                  "notices",
                  "disabled",
                ]),
              ),
            },
            onEmit: { Sent: () => Message.Saved() },
            view: (form) => inputs(form, choices, false),
          }),
          h.div.class("row").children(
            !disabled &&
              ResetButton(h, {
                props: {
                  subject: id,
                  label: hasJoined ? own.sendReset : own.inviteAgain,
                  success: own.linkSent,
                },
              }),
            isTwoStep &&
              !disabled &&
              LinkButton(h, {
                label: own.letIn.action,
                icon: "key",
                href: StaffRoute.LettingIn.href({ params: { id } }),
              }),
          ),
        );
      };

      const { admins: wanted, departments, roles } = h.queries;
      const found = AsyncResult.all({ admins: wanted, choices: AsyncResult.all({ departments, roles }) });

      const add = { label: own.add, href: StaffRoute.Admins.href({ search: { edit: "new" } }) };
      return Page(h, {
        props: { title: titles.Admins },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, found, ({ admins, choices }) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, admins, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: {
                            name: "",
                            email: "",
                            roleId: "",
                            departments: [],
                            language: words.house,
                            timeZone: null,
                            notices: { tickets: "now" },
                            disabled: false,
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, choices, true),
                      }),
                  },
                  changing: { title: own.edit, form: (admin) => changing(admin, choices) },
                }),
                Table(h, words, {
                  rows: admins,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name, picture }) =>
                        h.div
                          .class("row")
                          .children(
                            picture === null
                              ? h.span.class("face").children(Icon(h, "customer"))
                              : h.img.class("face").attrs({ src: portraitAt(visit.site, picture), alt: "" }),
                            h.a.attr("href", StaffRoute.Admins.href({ search: { edit: id } })).children(name),
                          ),
                    },
                    { name: own.email, cell: ({ email }) => email },
                    { name: own.role, cell: ({ role }) => role },
                    {
                      name: texts.titles.Notebook,
                      cell: ({ id }) =>
                        visit.may("all") &&
                        h.a
                          .attr("href", StaffRoute.Notebook.href({ search: { of: id } }))
                          .children(planning.notebook.read),
                    },
                    {
                      name: setup.state,
                      cell: ({ disabled, hasJoined }) =>
                        disabled
                          ? Status(h, "bad", own.shut)
                          : hasJoined
                            ? Status(h, "good", own.active)
                            : Status(h, "warn", own.invited),
                    },
                    {
                      name: own.twoStep,
                      cell: ({ isTwoStep }) => (isTwoStep ? common.yes : common.no),
                    },
                    {
                      name: own.lastLogin,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? setup.never : Moment(h, words, lastLoginAt)),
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
      ListAdmins.layer,
      ListRoles.layer,
      ListDepartments.layer,
      AddAdmin.layer,
      EditAdmin.layer,
      SendReset.layer,
    ]),
  );
