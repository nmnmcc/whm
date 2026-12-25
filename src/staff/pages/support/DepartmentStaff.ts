/** Which departments each of the staff belongs to. They see the tickets of those, or all if they belong to none. */
import { Array, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import type { Wording } from "#components/Words";
import { AdminId, DepartmentId } from "#domain/Ids";
import type { Need } from "#domain/Permission";
import type { DepartmentMember, DepartmentView } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";

export class ListMembers extends UiHttpApi.QueryService<ListMembers>()("staff/ListMembers", {
  ...queries,
  group: "desk",
  endpoint: "departmentMembers",
}) {}
export class Belong extends UiHttpApi.CommandService<Belong>()("staff/Belong", {
  ...commands,
  group: "admins",
  endpoint: "belong",
}) {}

const Belonging = Toggle.make(
  "Belonging",
  Schema.Struct({ id: AdminId, department: DepartmentId }),
  (params, belongs) => Belong.make({ params, payload: { belongs } }),
);

interface Reads {
  readonly texts: StaffTexts;
  readonly visit: { readonly may: (need: Need) => boolean };
  readonly words: Wording;
}

/** The box that says whether somebody belongs to a department. */
export const belonging = <M>(
  h: Html.H<M>,
  { texts, visit }: Reads,
  { departments, id }: DepartmentMember,
  department: DepartmentId,
  said: { readonly label: string; readonly isBare?: boolean },
) => {
  const { joined, left } = texts.support.departments;
  return Belonging(h, {
    key: `${id} ${department}`,
    props: {
      subject: { id, department },
      id: `${id} ${department}`,
      isOn: Array.contains(departments, department),
      isOff: !visit.may("admins.change"),
      isBox: true,
      told: { on: joined, off: left },
      ...said,
    },
  });
};

export const StaffTable = <M>(
  h: Html.H<M>,
  reads: Reads,
  departments: ReadonlyArray<DepartmentView>,
  members: ReadonlyArray<DepartmentMember>,
) => {
  const { texts, words } = reads;
  const { departments: own } = texts.support;
  return Table(h, words, {
    rows: members,
    key: ({ id }) => id,
    empty: { add: null },
    columns: [
      {
        name: own.staff,
        cell: ({ departments: theirs, id, isInvited, name }) =>
          h.span
            .class("row")
            .children(
              h.a.attr("href", StaffRoute.Admin.href({ params: { id } })).children(name),
              isInvited && h.span.class("faint small").children(own.invited),
              Array.isReadonlyArrayEmpty(theirs) && h.span.class("faint small").children(own.allTickets),
            ),
      },
      ...Array.map(departments, ({ id, name }) => {
        const label = words.translate(name);
        return {
          name: label,
          cell: (member: DepartmentMember) =>
            belonging(h, reads, member, id, { label: words.messages.common.about(member.name, label), isBare: true }),
        };
      }),
      { name: own.openTickets, isNumber: true, cell: ({ open }) => words.format.number(open) },
    ],
  });
};
