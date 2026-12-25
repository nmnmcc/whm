/** The form that shuts a colleague out, now or at a time, and gives their work to others. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import { AdminId } from "#domain/Ids";
import { grants, type Permission } from "#domain/Permission";
import { type AdminDetail, type AdminView, Leaving, type RoleView, WorkKind } from "#domain/Staff";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { workNames } from "./AdminParts.ts";

export class Leave extends UiHttpApi.CommandService<Leave>()("staff/LeaveAdmin", {
  ...commands,
  group: "admins",
  endpoint: "leave",
}) {}

const Sheet = Form.about("LeavingForm", AdminId, {
  input: Leaving,
  command: Leave,
  needs: "admins.change",
  args: (payload, id) => ({ params: { id }, payload }),
});

/** What somebody has to see to go on with the work. */
const needs: Readonly<Record<WorkKind, Permission | null>> = {
  tickets: "support",
  todos: null,
  projects: "projects",
  waiting: null,
};

const nobody = { tickets: null, todos: null, projects: null, waiting: null };

export const LeavingForm = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  {
    admins,
    detail,
    roles,
  }: {
    readonly detail: AdminDetail;
    readonly admins: ReadonlyArray<AdminView>;
    readonly roles: ReadonlyArray<RoleView>;
  },
  onSent: () => M,
) => {
  const own = texts.setup.admins.leave;
  const others = Array.filter(admins, ({ disabled, id }) => !disabled && id !== detail.id);
  const heirsFor = (kind: WorkKind) => {
    const need = needs[kind];
    return Array.filter(
      others,
      ({ roleId }) =>
        need === null || Array.some(roles, ({ id, permissions }) => id === roleId && grants(permissions, need)),
    );
  };
  const names = workNames(texts);

  return Sheet(h, {
    props: {
      subject: detail.id,
      initial: Form.filled(Leaving)({
        at: detail.leavesAt,
        heirs: detail.departure?.heirs ?? nobody,
        removesKeys: detail.departure?.removesKeys ?? detail.keys > 0,
      }),
    },
    onEmit: { Sent: onSent },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      const heirs = fields.cell("heirs");
      // Until the time comes they may get what they do not have yet.
      const isLater = form.whole.value.at !== null;
      const kinds = Array.filter(WorkKind.literals, (kind) => isLater || detail.work[kind] > 0);
      return fields.form(
        fields.optionalMoment(fields.cell("at"), { label: own.at, hint: own.atHint }),
        Array.isReadonlyArrayNonEmpty(kinds) &&
          Part(
            h,
            { title: own.handOver },
            ...Array.map(kinds, (kind) => {
              const much = detail.work[kind];
              const name = names[kind];
              return h.div.key(kind).children(
                fields.optionalSelect(Form.at(heirs, kind), {
                  label: much === 0 ? name : texts.logs.failures.about(name, words.format.number(much)),
                  none: own.nobody,
                  options: Array.map(heirsFor(kind), (heir) => ({ value: heir.id, label: heir.name })),
                }),
              );
            }),
          ),
        detail.keys > 0 &&
          fields.checkbox(fields.cell("removesKeys"), {
            label: own.removesKeys(words.format.count(detail.keys)),
          }),
        fields.submit(own.action, "bad"),
      );
    },
  });
};
