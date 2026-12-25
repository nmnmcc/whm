/** A role: who has it, what it may do, and what waits for those who have it. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { RoleId } from "#domain/Ids";
import { covers, grants, type Permission } from "#domain/Permission";
import { RoleInput } from "#domain/Staff";
import { QueueKind } from "#domain/Vocabulary";
import { needsOfWaiting } from "#domain/Workbench";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { changesOf, permissionFields } from "../../Permissions.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "admins";

class GetRole extends UiHttpApi.QueryService<GetRole>()("staff/GetRole", { ...queries, group, endpoint: "role" }) {}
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

class LookAs extends UiHttpApi.CommandService<LookAs>()("staff/LookAs", {
  ...commands,
  // The page before it is not for that role. Another one is loaded as a whole.
  invalidates: () => [],
  group: "staffSignIn",
  endpoint: "lookAs",
}) {}

const EditForm = Form.about("EditForm", RoleId, {
  input: RoleInput,
  command: EditRole,
  args: (payload, id) => ({ params: { id }, payload }),
});
type Values = typeof RoleInput.Encoded;

const LookButton = Action.make("LookButton", RoleId, {
  command: LookAs,
  needs: "admins",
  args: (roleId) => ({ payload: { roleId } }),
});
const RemoveButton = Action.make("RemoveButton", RoleId, {
  command: RemoveRole,
  needs: "admins.delete",
  args: (id) => ({ params: { id } }),
  backTo: () => StaffRoute.Roles.href(),
});

/** The fields of a role. Whoever changes one sees what is not saved yet. */
export const roleFields = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Values>,
  { isNew, may }: { readonly isNew: boolean; readonly may: (permission: Permission) => boolean },
) => {
  const { permissions: rights, setup } = texts;
  const { common } = words.messages;
  const fields = Fields.of(h, words, form);
  const permissions = fields.cell("permissions");
  const leavesOut = fields.cell("leavesOut");
  const changes = isNew ? [] : changesOf(texts, words, form.known.permissions, permissions.value);

  return fields.sheet(
    h.div.children(fields.text(fields.cell("name"), { label: setup.name })),
    h.div.children(
      permissionFields(h, words, fields, texts, permissions, {
        label: setup.roles.permissions,
        may,
        everything: may("all") ? rights.everything : null,
        changed: Array.map(changes, ({ area }) => area),
      }),
    ),
    Array.isReadonlyArrayNonEmpty(changes) &&
      Part(
        h,
        { title: rights.changes },
        Table(h, words, {
          rows: changes,
          key: ({ key }) => key,
          columns: [
            { name: rights.name, cell: ({ name }) => name },
            { name: rights.before, cell: ({ before }) => before },
            { name: rights.after, cell: ({ after }) => after },
            { name: null, cell: ({ undone }) => fields.changes(common.undo, permissions.set(undone)) },
          ],
        }),
      ),
    h.div.children(
      fields.group(
        leavesOut.path,
        { label: texts.frame.areas.overview },
        h.div.class("rights-single").children(
          // What they cannot see is of no use to them.
          ...Array.map(
            Array.filter(QueueKind.literals, (kind) => {
              const need = needsOfWaiting[kind];
              return need === "any" || grants(permissions.value, need);
            }),
            (kind) =>
              fields.checkbox(
                {
                  path: `${leavesOut.path}.${kind}`,
                  value: !Array.contains(leavesOut.value, kind),
                  set: (isWaiting) => {
                    const others = Array.filter(leavesOut.value, (one) => one !== kind);
                    return leavesOut.set(isWaiting ? others : [...others, kind]);
                  },
                },
                { label: words.messages.vocabulary.queueKind[kind] },
              ),
          ),
        ),
      ),
    ),
    isNew ? fields.finish(common.save, StaffRoute.Roles.href()) : fields.save(),
  );
};

const Message = UiSchema.TaggedEnum({ Looked: {} });

export const Role = Html.component({
  name: "Role",
  props: Schema.Struct({ route: StaffRoute.subset(["Role"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { role: { query: GetRole, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Looked: ($) => $.run(Leave.make({ to: StaffRoute.Queue.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup } = texts;
      const own = setup.roles;
      const { common } = words.messages;

      return LoadedPage(h, words, h.queries.role, ({ admins, id, keys, leavesOut, name, permissions }) => {
        const mayChange = covers(visit.session?.permissions ?? [], permissions);

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  mayChange &&
                    LookButton(h, {
                      props: { subject: id, label: own.look, icon: "eye", look: "side" },
                      onEmit: { Done: () => Message.Looked() },
                    }),
                  mayChange &&
                    Array.isReadonlyArrayEmpty(admins) &&
                    RemoveButton(h, {
                      props: {
                        subject: id,
                        label: common.remove,
                        doubt: { question: catalog.question(name), consequence: catalog.consequence },
                      },
                    }),
                ],
              }),
              Figures(h, [
                [
                  own.staff,
                  Array.isReadonlyArrayEmpty(admins)
                    ? "–"
                    : h.ul.children(
                        ...Array.map(admins, (admin) =>
                          h.li
                            .key(admin.id)
                            .children(
                              h.a
                                .attr("href", StaffRoute.Admin.href({ params: { id: admin.id } }))
                                .children(admin.name),
                            ),
                        ),
                      ),
                ],
                [own.keys, words.format.number(keys)],
              ]),
              mayChange
                ? EditForm(h, {
                    key: id,
                    props: { subject: id, initial: { name, permissions, leavesOut } },
                    view: (form) => roleFields(h, h.reads, form, { isNew: false, may: visit.may }),
                  })
                : h.p.class("notice").children(setup.beyondYou),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetRole.layer, EditRole.layer, RemoveRole.layer, LookAs.layer]));
