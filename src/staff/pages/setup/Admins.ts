import { Icon } from "@nmnmcc/material/Icon";
/** The colleagues who use these pages. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages, ZoneField } from "#components/Profile";
import { Badge, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { AdminId } from "#domain/Ids";
import { covers } from "#domain/Permission";
import { AdminInput, type AdminView, type RoleView } from "#domain/Staff";
import type { DepartmentView } from "#domain/Support";

import { commands, portraitAt, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { noticesIn } from "../profile/Notices.ts";
import { ListDepartments } from "../support/Desk.ts";
import { ListRoles } from "./Parts.ts";

const group = "admins";

class ListAdmins extends UiHttpApi.QueryService<ListAdmins>()("staff/ListAdmins", {
  ...queries,
  group,
  endpoint: "list",
}) {}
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
class RemoveSteps extends UiHttpApi.CommandService<RemoveSteps>()("staff/RemoveStepsOfAdmin", {
  ...commands,
  group,
  endpoint: "removeSecondSteps",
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
const RemoveStepsButton = Action.make("RemoveStepsButton", AdminId, { command: RemoveSteps, args });

const { Admins: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

interface Choices {
  readonly roles: ReadonlyArray<typeof RoleView.Type>;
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
        return fields.form(
          fields.text(fields.cell("name"), { label: profile.own.name, hint: own.nameHint }),
          fields.text(fields.cell("email"), {
            label: own.email,
            type: "email",
            hint: isNew ? own.emailHint : undefined,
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
          fields.checks(fields.cell("notices"), noticesIn(texts)),
          !isNew && fields.checkbox(fields.cell("disabled"), { label: own.disabled, hint: own.disabledHint }),
          fields.finish(common.save, StaffRoute.Admins.href()),
        );
      };

      const changing = (admin: typeof AdminView.Type, choices: Choices) => {
        const role = Array.findFirst(choices.roles, ({ id }) => id === admin.roleId);
        if (!Option.exists(role, ({ permissions }) => covers(mine, permissions))) {
          return h.p.class("notice").children(setup.beyondYou);
        }
        const { disabled, hasPassword, id, isTwoStep, name } = admin;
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
                  label: hasPassword ? own.sendReset : own.inviteAgain,
                  success: own.linkSent,
                },
              }),
            isTwoStep &&
              RemoveStepsButton(h, {
                props: {
                  subject: id,
                  label: own.removeSteps,
                  look: "bad",
                  doubt: { question: own.stepsQuestion(name), consequence: own.stepsConsequence },
                },
              }),
          ),
        );
      };

      const { admins: wanted, departments, roles } = h.queries;
      const found = AsyncResult.all({ admins: wanted, choices: AsyncResult.all({ departments, roles }) });

      return Page(h, {
        props: { title: titles.Admins },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: own.add, href: StaffRoute.Admins.href({ search: { edit: "new" } }) }),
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
                            notices: ["tickets"],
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
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name, picture }) =>
                        h.div
                          .class("row")
                          .children(
                            picture === null
                              ? h.span.class("face").children(Icon(h, "account_circle"))
                              : h.img.class("face").attrs({ src: portraitAt(visit.site, picture), alt: "" }),
                            h.a.attr("href", StaffRoute.Admins.href({ search: { edit: id } })).children(name),
                          ),
                    },
                    { name: own.email, cell: ({ email }) => email },
                    { name: own.role, cell: ({ role }) => role },
                    {
                      name: texts.titles.Notebook,
                      needsName: true,
                      cell: ({ id }) =>
                        visit.may("all") &&
                        h.a
                          .attr("href", StaffRoute.Notebook.href({ search: { of: id } }))
                          .children(planning.notebook.read),
                    },
                    {
                      name: setup.state,
                      cell: ({ disabled, hasPassword }) =>
                        disabled
                          ? Badge(h, "bad", own.shut)
                          : hasPassword
                            ? Badge(h, "good", own.active)
                            : Badge(h, "warn", own.invited),
                    },
                    {
                      name: own.twoStep,
                      needsName: true,
                      cell: ({ isTwoStep }) => (isTwoStep ? common.yes : common.no),
                    },
                    {
                      name: own.lastLogin,
                      needsName: true,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? own.notYet : Moment(h, words, lastLoginAt)),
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
      RemoveSteps.layer,
    ]),
  );
