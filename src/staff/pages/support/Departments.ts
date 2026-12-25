/** Whom customers and guests can write to, in the order in which they choose among them, and who answers there. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { GoingOn } from "#components/GoingOn";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { SortedTable } from "#components/SortedTable";
import { told } from "#components/Toasts";
import * as Toggle from "#components/Toggle";
import * as Wish from "#components/Wish";
import { Words } from "#components/Words";
import { DepartmentId } from "#domain/Ids";
import { targetOf } from "#domain/ReplyTimes";
import { DepartmentInput } from "#domain/Support";
import { Priority } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { EditDepartment } from "./DepartmentForm.ts";
import { Belong, ListMembers, StaffTable } from "./DepartmentStaff.ts";
import { GetReplyTimes, ListDepartments } from "./Desk.ts";

class CountOpenTickets extends UiHttpApi.QueryService<CountOpenTickets>()("staff/CountOpenTickets", {
  ...queries,
  group: "desk",
  endpoint: "departmentCounts",
}) {}
class ArrangeDepartments extends UiHttpApi.CommandService<ArrangeDepartments>()("staff/ArrangeDepartments", {
  ...commands,
  group: "desk",
  endpoint: "arrangeDepartments",
}) {}

/** Has people choose a department on the pages, or only write to its address, without its form. */
const PublicSwitch = Toggle.make(
  "PublicSwitch",
  Schema.Struct({ id: DepartmentId, department: DepartmentInput }),
  ({ department, id }, isPublic) =>
    EditDepartment.make({ params: { id }, payload: { ...department, hidden: !isPublic } }),
);

/** The order in which somebody has put them, until the server has it. */
const Order = Schema.Struct({ ids: Schema.optionalKey(Schema.Array(DepartmentId)) });
const isId = Schema.is(DepartmentId);

const Message = UiSchema.TaggedEnum({
  Moved: { ids: Schema.Array(DepartmentId) },
  Arranged: {},
  Refused: { change: Order, before: Order, failure: Failure },
});

export const Departments = Html.component({
  name: "Departments",
  props: Schema.Struct({ route: StaffRoute.subset(["Departments"]) }),
  model: Wish.Wish(Order),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, going: GoingOn },
  queries: {
    departments: { query: ListDepartments, args: () => ({}) },
    counts: { query: CountOpenTickets, args: () => ({}) },
    times: { query: GetReplyTimes, args: () => ({}) },
    members: { query: ListMembers, args: ({ reads: { visit } }) => (visit.may("admins") ? {} : undefined) },
  },
})
  .make({
    init: () => Wish.none,
    update: {
      Moved: ($, { ids }) => {
        const change = { ids };
        const wish = Wish.wished({}, $.model, $.reads.going, change);
        return $.set(wish).run(
          ArrangeDepartments.make({ payload: ids }).pipe(
            Command.match({
              onSuccess: () => Message.Arranged(),
              onFailure: (failure) => Message.Refused({ change, before: wish.before, failure }),
            }),
          ),
        );
      },
      Arranged: ($) => Wish.granted($.model, $.reads.going),
      Refused: ($, { before, change, failure }) =>
        $.set(Wish.refused($.model, $.reads.going, change, before)).send(
          ToastProvider,
          told(explain(failure, $.reads.words)),
        ),
    },
    view: (h, wish) => {
      const { going, texts, visit, words } = h.reads;
      const { format, translate } = words;
      const { departments: own } = texts.support;
      const { counts, departments: all, members, times } = h.queries;
      const { ids } = Wish.shown<typeof Order.Type>({}, wish, going);
      const isOff = !visit.may("settings.change");
      const add = { label: own.add, icon: "add" as const, href: StaffRoute.NewDepartment.href() };

      return Page(h, {
        props: { title: texts.titles.Departments },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), actions: [Opening(h, { props: add })] }),
            Loaded(
              h,
              words,
              AsyncResult.all({ departments: all, open: counts, usual: times }),
              ({ departments, open, usual }) =>
                SortedTable(h, words, {
                  rows: departments,
                  key: ({ id }) => id,
                  name: ({ name }) => translate(name),
                  order: ids,
                  onOrder: (keys) => Message.Moved({ ids: Array.filter(keys, isId) }),
                  isOff,
                  empty: { add },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.Department.href({ params: { id } })).children(translate(name)),
                    },
                    { name: own.email, cell: ({ email }) => email },
                    {
                      name: own.access,
                      cell: ({ customersOnly, hidden }) =>
                        hidden ? own.mailOnly : customersOnly ? own.customers : own.everyone,
                    },
                    {
                      name: own.staff,
                      cell: ({ staff }) => format.list(Array.map(staff, ({ name }) => name)),
                    },
                    {
                      name: own.firsts,
                      cell: ({ targets }) =>
                        Array.join(
                          Array.map(Array.reverse(Priority.literals), (priority) => {
                            const minutes = targetOf(targets, usual.targets, { isFirst: true, priority });
                            return minutes === null ? "–" : format.worked(minutes);
                          }),
                          " / ",
                        ),
                    },
                    {
                      name: own.isPublic,
                      cell: (department) =>
                        PublicSwitch(h, {
                          key: department.id,
                          props: {
                            subject: { id: department.id, department },
                            id: department.id,
                            isOn: !department.hidden,
                            isOff,
                            label: words.messages.common.about(translate(department.name), own.isPublic),
                            isBare: true,
                            told: { on: own.shown, off: own.hiddenNow },
                          },
                        }),
                    },
                    {
                      name: own.open,
                      isNumber: true,
                      cell: ({ id }) =>
                        format.number(
                          Option.match(
                            Array.findFirst(open, (each) => each.id === id),
                            { onNone: () => 0, onSome: (each) => each.open },
                          ),
                        ),
                    },
                  ],
                }),
            ),
            visit.may("admins") &&
              Part(
                h,
                { title: own.staff },
                Loaded(h, words, AsyncResult.all({ departments: all, staff: members }), ({ departments, staff }) =>
                  StaffTable(h, h.reads, departments, staff),
                ),
              ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListDepartments.layer,
      CountOpenTickets.layer,
      GetReplyTimes.layer,
      ListMembers.layer,
      ArrangeDepartments.layer,
      EditDepartment.layer,
      Belong.layer,
    ]),
  );
