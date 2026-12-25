/** What the pages about tickets need alike. */
import { Array, DateTime, Layer, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { Ready } from "#components/Writing";
import type { StaffSession } from "#domain/Access";
import type { DepartmentId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { fieldPlaceholder, Placeholder } from "#domain/Placeholders";
import {
  type CannedReplyView,
  type Colleague,
  ColleagueView,
  DepartmentView,
  FieldPlaceholder,
  type StaffTicketView,
} from "#domain/Support";
import { TicketStatus } from "#domain/TicketStatus";
import { resolve } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { statusName } from "#localization/Statuses";

import { commands, queries } from "../../Client.ts";

export class ListDepartments extends UiHttpApi.QueryService<ListDepartments>()("staff/ListDepartments", {
  ...queries,
  group: "desk",
  endpoint: "departments",
}) {}
export class GetReplyTimes extends UiHttpApi.QueryService<GetReplyTimes>()("staff/GetReplyTimes", {
  ...queries,
  group: "desk",
  endpoint: "replyTimes",
}) {}
export class ListCannedReplies extends UiHttpApi.QueryService<ListCannedReplies>()("staff/ListCannedReplies", {
  ...queries,
  group: "desk",
  endpoint: "cannedReplies",
}) {}
export class ListPlaceholders extends UiHttpApi.QueryService<ListPlaceholders>()("staff/ListPlaceholders", {
  ...queries,
  group: "desk",
  endpoint: "placeholders",
}) {}
export class AddMailFilter extends UiHttpApi.CommandService<AddMailFilter>()("staff/AddMailFilter", {
  ...commands,
  group: "desk",
  endpoint: "addMailFilter",
}) {}

export class ListColleagues extends UiHttpApi.QueryService<ListColleagues>()("staff/ListColleagues", {
  ...queries,
  group: "desk",
  endpoint: "colleagues",
}) {}
export class ListStatuses extends UiHttpApi.QueryService<ListStatuses>()("staff/ListStatuses", {
  ...queries,
  group: "desk",
  endpoint: "statuses",
}) {}

/** Until when somebody waits for an answer. What is late stands out. */
export const DueBy = <M>(
  h: Html.H<M>,
  { format, openedAt }: Wording,
  at: DateTime.Utc,
  write: (at: DateTime.Utc) => string = format.instant,
) =>
  h.time
    .class("due", DateTime.isLessThan(at, openedAt) && "late")
    .attr("datetime", DateTime.formatIso(at))
    .children(write(at));

/** The last thing that has happened to a ticket, of those that the page shows. */
export const latestOf = ({ events }: StaffTicketView) => events[0]?.id ?? null;

/** What a ticket can have and who can take care of it, which forms offer, and what can stand in what they write. */
export const Choices = Schema.Struct({
  departments: Schema.Array(DepartmentView),
  statuses: Schema.Array(TicketStatus),
  colleagues: Schema.Array(ColleagueView),
  placeholders: Schema.Array(FieldPlaceholder),
});
export type Choices = typeof Choices.Type;

/** The queries for the choices, for a page that offers them. */
export const choices = {
  departments: { query: ListDepartments, args: () => ({}) },
  statuses: { query: ListStatuses, args: () => ({}) },
  colleagues: { query: ListColleagues, args: () => ({}) },
  placeholders: { query: ListPlaceholders, args: () => ({}) },
} as const;
export const choicesLayer = Layer.mergeAll(
  ListDepartments.layer,
  ListStatuses.layer,
  ListColleagues.layer,
  ListPlaceholders.layer,
);

/** Whether an administrator sees the tickets of a department. Those who belong to none see all. */
export const isSeenBy = (
  session: StaffSession | null,
  departments: ReadonlyArray<DepartmentView>,
  departmentId: string,
): boolean => {
  const own = Array.filter(departments, ({ staff }) => Array.some(staff, ({ id }) => id === session?.id));
  return Array.isReadonlyArrayEmpty(own) || Array.some(own, ({ id }) => id === departmentId);
};

/** Those of them who see the tickets of a department. */
export const thoseAt = <A extends Pick<ColleagueView, "departmentIds">>(
  colleagues: ReadonlyArray<A>,
  departmentId: string,
): ReadonlyArray<A> =>
  Array.filter(
    colleagues,
    ({ departmentIds }) =>
      Array.isReadonlyArrayEmpty(departmentIds) || Array.some(departmentIds, (id) => id === departmentId),
  );

/** Those who can take care of a ticket, as choices: first whoever asks, and then the others. */
export const colleaguesIn = (
  colleagues: ReadonlyArray<Colleague>,
  session: StaffSession | null,
  me: (name: string) => string,
  ...others: ReadonlyArray<Colleague>
) =>
  pipe(
    [...(session === null ? [] : [{ id: session.id, name: me(session.name) }]), ...colleagues, ...others],
    Array.dedupeWith((one, other) => one.id === other.id),
    Array.map(({ id, name }) => ({ value: id, label: name })),
  );

export const statusesIn = (words: Wording, statuses: ReadonlyArray<TicketStatus>) =>
  Array.map(statuses, (status) => ({ value: status.id, label: statusName(words, status) }));

export const departmentsIn = ({ translate }: Wording, departments: Choices["departments"]) =>
  Array.map(departments, ({ id, name }) => ({ value: id, label: translate(name) }));

/** The colleagues who see the tickets of a department, to be named in a note. */
export const mentionsIn = (
  { support: { ticket } }: StaffTexts,
  colleagues: ReadonlyArray<ColleagueView>,
  departmentId: DepartmentId,
  session: StaffSession | null,
): Ready => ({
  title: ticket.mention,
  icon: "customer",
  texts: pipe(
    colleagues,
    Array.filter(
      ({ departmentIds, id }) =>
        id !== session?.id &&
        (Array.isReadonlyArrayEmpty(departmentIds) || Array.contains(departmentIds, departmentId)),
    ),
    Array.map(({ id, name }) => ({ id, name, text: `@${name} ` })),
  ),
});

/** The texts that staff have ready, each in the first of these languages that it has. */
export const cannedIn = (
  { support }: StaffTexts,
  replies: ReadonlyArray<CannedReplyView>,
  preferred: ReadonlyArray<Language>,
): Ready => ({
  title: support.ticket.canned,
  texts: Array.map(replies, ({ category, id, message, name }) => {
    const text = resolve(message, preferred);
    return { id, name: category === "" ? name : `${category} · ${name}`, glimpse: text, text };
  }),
});

/** The words that stand for something in what staff write, those of custom fields after the others. */
export const placeholdersIn = (
  { translate }: Wording,
  { support }: StaffTexts,
  fields: ReadonlyArray<FieldPlaceholder>,
): Ready => ({
  title: support.placeholders,
  texts: [
    ...Array.map(Placeholder.literals, (name) => ({ id: name, name: support.placeholder[name], text: `{{${name}}}` })),
    ...Array.map(fields, ({ key, name }) => {
      const placeholder = fieldPlaceholder(key);
      return { id: placeholder, name: translate(name), glimpse: placeholder, text: `{{${placeholder}}}` };
    }),
  ],
});
