/** A department: what is said of it, what it asks, who answers there, and how well that went of late. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Beside, Head, Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { DepartmentId } from "#domain/Ids";
import { countedDays } from "#domain/ReplyTimes";
import { DepartmentInput } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { departmentEffects, Succession } from "../../Succession.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddFieldForm, blankFor, FieldFront, fieldLayers, ListFields, newFieldInputs } from "../setup/FieldForm.ts";
import { GetSettings } from "../setup/Parts.ts";
import { departmentFields, EditDepartment } from "./DepartmentForm.ts";
import { Belong, belonging, ListMembers } from "./DepartmentStaff.ts";
import { departmentsIn, GetReplyTimes, ListDepartments } from "./Desk.ts";

class GetDepartment extends UiHttpApi.QueryService<GetDepartment>()("staff/GetDepartment", {
  ...queries,
  group: "desk",
  endpoint: "department",
}) {}
class GetDepartmentUses extends UiHttpApi.QueryService<GetDepartmentUses>()("staff/GetDepartmentUses", {
  ...queries,
  group: "desk",
  endpoint: "departmentUses",
}) {}
class RemoveDepartment extends UiHttpApi.CommandService<RemoveDepartment>()("staff/RemoveDepartment", {
  ...commands,
  group: "desk",
  endpoint: "removeDepartment",
}) {}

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
  backTo: () => StaffRoute.Departments.href(),
});

const Message = UiSchema.TaggedEnum({ Closed: {} });
const { Department: address } = Router.navigable(StaffRoute);

export const Department = Html.component({
  name: "Department",
  props: Schema.Struct({ route: StaffRoute.subset(["Department"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    department: { query: GetDepartment, args: ({ props: { route } }) => ({ params: route.params }) },
    departments: { query: ListDepartments, args: () => ({}) },
    fields: { query: ListFields, args: () => ({ query: {} }) },
    times: { query: GetReplyTimes, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
    members: { query: ListMembers, args: ({ reads: { visit } }) => (visit.may("admins") ? {} : undefined) },
    uses: {
      query: GetDepartmentUses,
      args: ({ props: { route } }) => (route.search.form === "remove" ? { params: route.params } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: { Closed: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, translate } = words;
      const { common } = words.messages;
      const { departments: own, succession } = texts.support;
      const { customFields } = texts.setup;
      const { params, search } = h.props.route;
      const { id } = params;
      const { department, departments, fields, members, settings, times, uses } = h.queries;
      const at = (next: typeof search) => StaffRoute.Department.href({ params, search: next });
      const back = at({});
      const { language = words.house } = search;

      return LoadedPage(
        h,
        words,
        AsyncResult.all({ all: departments, found: department, questions: fields, settings, times }),
        ({ all, found, ...known }) => {
          const { lately } = found;
          const name = translate(found.name);
          const others = Array.filter(all, (other) => other.id !== id);
          const questions = Array.filter(
            known.questions,
            ({ owner }) => owner._tag === "Department" && owner.departmentId === id,
          );
          const opened = Array.findFirst(questions, (field) => field.id === search.field);
          const isRemoving = search.form === "remove" && Array.isReadonlyArrayNonEmpty(others);

          return Page(h, {
            props: { title: name },
            view: (page) =>
              h.section.class("stack stack-l").children(
                Head(h, {
                  title: page.title(h.h1),
                  actions: [
                    Array.isReadonlyArrayNonEmpty(others) &&
                      Opening(h, {
                        props: {
                          label: common.remove,
                          href: at({ form: "remove" }),
                          look: "side",
                          needs: "settings.delete",
                        },
                      }),
                  ],
                }),
                Beside(
                  h,
                  [
                    Part(
                      h,
                      { title: own.staff },
                      visit.may("admins")
                        ? Loaded(h, words, members, (staff) =>
                            h.div
                              .class("stack stack-s")
                              .children(
                                ...Array.map(staff, (member) =>
                                  belonging(h, h.reads, member, id, { label: member.name }),
                                ),
                              ),
                          )
                        : h.p(format.list(Array.map(found.staff, Struct.get("name")))),
                    ),
                    Part(
                      h,
                      { title: own.lately(format.days(countedDays)) },
                      Facts(h, [
                        [own.opened, format.number(lately.opened)],
                        [
                          own.inTime,
                          lately.kept.all === 0
                            ? "–"
                            : `${format.number(lately.kept.inTime)} / ${format.number(lately.kept.all)}`,
                        ],
                        [own.firstReply, lately.firstReply === null ? "–" : format.worked(lately.firstReply)],
                        [
                          own.score,
                          lately.score === null ? "–" : texts.reports.figures.rating(format.count(lately.score)),
                        ],
                      ]),
                    ),
                  ],
                  EditForm(h, {
                    key: id,
                    props: { subject: id, initial: filled(found) },
                    view: (form) =>
                      departmentFields(h, h.reads, form, {
                        isNew: false,
                        usual: { targets: known.times.targets, closesAfter: known.settings.closeTicketsAfter },
                        asked: Part(
                          h,
                          {
                            title: customFields.title,
                            more: Opening(h, {
                              props: { label: common.add, href: at({ field: "new" }), look: "text" },
                            }),
                          },
                          Table(h, words, {
                            rows: questions,
                            key: (field) => field.id,
                            empty: { text: customFields.empty, add: null },
                            columns: [
                              {
                                name: customFields.name,
                                cell: (field) =>
                                  h.a.attr("href", at({ field: field.id })).children(translate(field.name)),
                              },
                              { name: customFields.kind, cell: ({ shape }) => customFields.kinds[shape._tag] },
                              {
                                name: customFields.required,
                                cell: ({ required }) => (required ? common.yes : common.no),
                              },
                              {
                                name: own.seenBy,
                                cell: ({ staffOnly }) => (staffOnly ? own.staff : own.seenByAll),
                              },
                            ],
                          }),
                        ),
                      }),
                  }),
                ),
                Front(h, {
                  props: { title: isRemoving ? succession.remove(name) : null, name: "form" },
                  slots: {
                    form: h.div.children(
                      isRemoving &&
                        RemoveForm(h, {
                          props: { subject: id, initial: { successor: "" } },
                          view: (form) =>
                            Succession(h, h.reads, form, {
                              options: departmentsIn(words, others),
                              effects: Option.match(AsyncResult.value(uses), {
                                onNone: Array.empty,
                                onSome: (named) => departmentEffects(h.reads, named),
                              }),
                              back,
                            }),
                        }),
                    ),
                  },
                }),
                Front(h, {
                  props: {
                    title: search.field === "new" ? customFields.add : Option.isSome(opened) ? customFields.edit : null,
                    name: "field",
                  },
                  slots: {
                    form: h.div.children(
                      search.field === "new" &&
                        AddFieldForm(h, {
                          props: { subject: null, initial: blankFor({ _tag: "Department", departmentId: id }) },
                          onEmit: { Sent: () => Message.Closed() },
                          view: newFieldInputs(h, words, texts, {
                            back,
                            language,
                            open: (next) => at({ field: "new", language: next }),
                          }),
                        }),
                      Option.match(opened, {
                        onNone: () => null,
                        onSome: (field) =>
                          FieldFront(
                            h,
                            words,
                            texts,
                            {
                              field,
                              whose: "department",
                              back,
                              language,
                              open: (next) => at({ field: field.id, language: next }),
                            },
                            () => Message.Closed(),
                          ),
                      }),
                    ),
                  },
                }),
              ),
          });
        },
      );
    },
  })
  .pipe(
    Component.provide([
      ...fieldLayers,
      GetDepartment.layer,
      GetDepartmentUses.layer,
      ListDepartments.layer,
      ListMembers.layer,
      GetReplyTimes.layer,
      GetSettings.layer,
      EditDepartment.layer,
      RemoveDepartment.layer,
      Belong.layer,
    ]),
  );
