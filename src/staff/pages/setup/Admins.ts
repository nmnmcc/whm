/** The colleagues who use these pages, and those who are invited to. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Part } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { covers } from "#domain/Permission";
import { type AdminView, Invitations, type RoleView } from "#domain/Staff";
import type { DepartmentView } from "#domain/Support";

import { commands } from "../../Client.ts";
import { PermissionList } from "../../Permissions.ts";
import { AdminState, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { AdminBadge, Face, stateOf } from "./AdminParts.ts";
import { ListAdmins, ListRoles } from "./Parts.ts";

class Invite extends UiHttpApi.CommandService<Invite>()("staff/InviteAdmins", {
  ...commands,
  group: "admins",
  endpoint: "invite",
}) {}

const InviteForm = Form.make("InviteForm", {
  input: Invitations,
  command: Invite,
  needs: "admins.change",
  args: (payload) => ({ payload }),
});
type Values = typeof Invitations.Encoded;

const { Admins: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Sent: {} });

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
    update: { Sent: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { profile, setup, titles } = texts;
      const { admins: own } = setup;
      const { common } = words.messages;
      const { form: open, role, search = "", state } = h.props.route.search;
      const mayInvite = visit.may("admins.change");

      const inviting = (form: Fields.Parts<Values>, { departments, roles }: Choices) => {
        const fields = Fields.of(h, words, form);
        const { roleId } = form.whole.value;
        // Nobody gives away more than they have.
        const mine = Array.filter(roles, ({ permissions }) => covers(visit.session?.permissions ?? [], permissions));
        const chosen = Array.findFirst(mine, ({ id }) => id === roleId);
        return fields.form(
          fields.names(fields.cell("emails"), { label: own.emails, hint: own.emailsHint }),
          fields.select(fields.cell("roleId"), {
            label: own.role,
            options: Array.map(mine, ({ id, name }) => ({ value: id, label: name })),
          }),
          Array.isReadonlyArrayNonEmpty(departments) &&
            fields.checks(fields.cell("departments"), {
              label: own.departments,
              hint: own.departmentsHint,
              options: Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) })),
            }),
          fields.select(fields.cell("language"), { label: profile.own.language, options: languages }),
          fields.integer(fields.cell("days"), {
            label: own.validFor,
            unit: setup.settings.units.days(words.format.count(form.whole.value.days)),
          }),
          Option.isSome(chosen) &&
            Part(h, { title: setup.roles.permissions }, PermissionList(h, words, texts, chosen.value.permissions)),
          fields.submit(own.send),
        );
      };

      const sought = String.toLowerCase(String.trim(search));
      const isMeant = (admin: AdminView) =>
        (role === undefined || admin.roleId === role) &&
        (state === undefined || stateOf(admin) === state) &&
        Array.some([admin.name, admin.email], (text) => String.includes(sought)(String.toLowerCase(text)));

      const stateNames: Readonly<Record<AdminState, string>> = {
        active: own.active,
        invited: own.invited,
        leaving: own.leaving,
        shut: own.shut,
      };

      const { admins: wanted, departments, roles: known } = h.queries;
      const found = AsyncResult.all({ admins: wanted, roles: known, departments });
      const add = { label: own.add, href: StaffRoute.Admins.href({ search: { form: "invite" } }) };

      return Page(h, {
        props: { title: titles.Admins },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, found, ({ admins, ...choices }) => {
              const isInviting = open === "invite" && mayInvite;
              const shown = Array.filter(admins, isMeant);
              return h.div.class("stack").children(
                Filter(
                  h,
                  FilterText({ label: common.search, name: "search", value: h.props.route.search.search }),
                  FilterChoice({
                    label: own.role,
                    name: "role",
                    value: role,
                    options: Array.map(choices.roles, ({ id, name }) => ({ value: id, label: name })),
                  }),
                  FilterChoice({
                    label: setup.state,
                    name: "state",
                    value: state,
                    options: Array.map(AdminState.literals, (value) => ({ value, label: stateNames[value] })),
                  }),
                ),
                Table(h, words, {
                  rows: shown,
                  key: ({ id }) => id,
                  empty: { text: common.nothing, add: null },
                  columns: [
                    {
                      name: setup.name,
                      cell: (admin) =>
                        h.div.class("row").children(
                          Face(h, visit, admin),
                          h.div(
                            h.div(
                              h.a
                                .attr("href", StaffRoute.Admin.href({ params: { id: admin.id } }))
                                .children(admin.name),
                            ),
                            // Until they join, they are called by it.
                            admin.email !== admin.name && h.small(admin.email),
                          ),
                        ),
                    },
                    { name: own.role, cell: (admin) => admin.role },
                    { name: setup.state, isShort: true, cell: (admin) => AdminBadge(h, words, texts, admin) },
                    { name: own.twoStep, cell: ({ isTwoStep }) => (isTwoStep ? common.yes : common.no) },
                    {
                      name: own.lastLogin,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? setup.never : Moment(h, words, lastLoginAt)),
                    },
                  ],
                }),
                Front(h, {
                  props: { title: isInviting ? own.add : null, name: "form" },
                  slots: {
                    form: isInviting
                      ? InviteForm(h, {
                          props: {
                            subject: null,
                            initial: { emails: [], roleId: "", departments: [], language: words.house, days: 7 },
                          },
                          onEmit: { Sent: () => Message.Sent() },
                          view: (form) => inviting(form, choices),
                        })
                      : null,
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([ListAdmins.layer, ListRoles.layer, ListDepartments.layer, Invite.layer, PatchAddress.layer]),
  );
