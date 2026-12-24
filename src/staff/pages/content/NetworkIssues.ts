/** Outages and maintenance, as the operator tells about them. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { NetworkIssueId } from "#domain/Ids";
import { IssueUpdateInput, NetworkIssueEdit } from "#domain/NetworkIssues";
import { IssueKind, Priority, ServerPart } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { IssueCourse, updateFields } from "./IssueCourse.ts";
import { ListPictures, newestOf } from "./PictureForm.ts";

class ListNetworkIssues extends UiHttpApi.QueryService<ListNetworkIssues>()("staff/ListNetworkIssues", {
  ...queries,
  group: "staffContent",
  endpoint: "networkIssues",
}) {}
class ListAffectedServers extends UiHttpApi.QueryService<ListAffectedServers>()("staff/ListAffectedServers", {
  ...queries,
  group: "setup",
  endpoint: "servers",
}) {}
class AddNetworkIssue extends UiHttpApi.CommandService<AddNetworkIssue>()("staff/AddNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "addNetworkIssue",
}) {}
class EditNetworkIssue extends UiHttpApi.CommandService<EditNetworkIssue>()("staff/EditNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "editNetworkIssue",
}) {}
class RemoveNetworkIssue extends UiHttpApi.CommandService<RemoveNetworkIssue>()("staff/RemoveNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "removeNetworkIssue",
}) {}

/** Whoever writes one by hand tells of it at once. */
const NewIssue = Schema.Struct({ issue: NetworkIssueEdit, update: IssueUpdateInput });
const AddForm = Form.make("AddForm", {
  input: NewIssue,
  command: AddNetworkIssue,
  args: ({ issue, update }) => ({ payload: { ...issue, update } }),
});
const EditForm = Form.about("EditForm", NetworkIssueId, {
  input: NetworkIssueEdit,
  command: EditNetworkIssue,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(NetworkIssueEdit);

const RemoveButton = Action.make("RemoveButton", NetworkIssueId, {
  command: RemoveNetworkIssue,
  needs: "content.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { NetworkIssues: address } = Router.navigable(StaffRoute);

export const NetworkIssues = Html.component({
  name: "NetworkIssues",
  props: Schema.Struct({ route: StaffRoute.subset(["NetworkIssues"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    issues: { query: ListNetworkIssues, args: ({ props }) => ({ query: props.route.search }) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
    // Not everyone who writes the news may see the servers. Others leave what is chosen as it is.
    servers: { query: ListAffectedServers, args: ({ reads: { visit } }) => (visit.may("settings") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { announcements, networkIssues: own } = texts.content;
      const { before, course, edit } = h.props.route.search;
      const back = StaffRoute.NetworkIssues.href();
      const pictures = newestOf(h.queries.pictures);
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), Array.empty);

      const inputs = <Whole extends object>(
        fields: Fields.Fields<typeof Message.Type, Whole>,
        issue: Form.Cell<typeof NetworkIssueEdit.Encoded, Whole>,
      ) =>
        [
          fields.translated(Form.at(issue, "title"), { label: announcements.title }),
          fields.select(Form.at(issue, "kind"), {
            label: own.kind,
            options: Array.map(IssueKind.literals, (value) => ({ value, label: vocabulary.issueKind[value] })),
          }),
          fields.select(Form.at(issue, "priority"), {
            label: own.priority,
            options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
          }),
          Array.isReadonlyArrayNonEmpty(servers) &&
            fields.optionalSelect(Form.at(issue, "serverId"), {
              label: own.server,
              none: own.noServer,
              options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
            }),
          fields.checks(Form.at(issue, "parts"), {
            label: own.parts,
            options: Array.map(ServerPart.literals, (value) => ({ value, label: vocabulary.serverPart[value] })),
          }),
          fields.moment(Form.at(issue, "startsAt"), { label: own.startsAt }),
        ] as const;

      const add = {
        label: own.add,
        href: StaffRoute.NetworkIssues.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.NetworkIssues },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.issues, (issues) =>
              h.div.class("stack").children(
                Editing(h, edit, issues.entries, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: {
                            issue: {
                              title: {},
                              kind: "outage",
                              serverId: null,
                              parts: [],
                              priority: "medium",
                              startsAt: words.openedAt,
                            },
                            update: { status: "investigating", body: {}, endsAt: null, nextAt: null, isMailed: true },
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(
                            ...inputs(fields, fields.cell("issue")),
                            ...updateFields(h.reads, fields, fields.cell("update"), pictures),
                            fields.finish(common.save, back),
                          );
                        },
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (issue) =>
                      EditForm(h, {
                        props: { subject: issue.id, initial: filled(issue) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(...inputs(fields, form.whole), fields.finish(common.save, back));
                        },
                      }),
                  },
                }),
                Front(h, {
                  props: { title: course === undefined ? null : own.course, name: "course" },
                  slots: {
                    form: h.div
                      .key(course ?? "none")
                      .children(
                        course !== undefined &&
                          IssueCourse(h, { props: { id: course }, onEmit: { Saved: () => Message.Saved() } }),
                      ),
                  },
                }),
                Table(h, words, {
                  rows: issues.entries,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: announcements.title,
                      cell: ({ id, title }) =>
                        h.a
                          .attr("href", StaffRoute.NetworkIssues.href({ search: { edit: id } }))
                          .children(words.translate(title)),
                    },
                    { name: own.kind, cell: ({ kind }) => vocabulary.issueKind[kind] },
                    {
                      name: own.status,
                      cell: ({ status }) => (status === null ? own.draft : IssueBadge(h, words, status)),
                    },
                    { name: own.startsAt, cell: ({ startsAt }) => Moment(h, words, startsAt) },
                    {
                      name: own.endsAt,
                      cell: ({ endsAt }) => endsAt !== null && Moment(h, words, endsAt),
                    },
                    {
                      name: null,
                      cell: ({ id }) =>
                        h.a
                          .attr("href", StaffRoute.NetworkIssues.href({ search: { course: id } }))
                          .children(own.course),
                    },
                    {
                      name: null,
                      cell: ({ id, title }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "text",
                            doubt: {
                              question: texts.catalog.question(words.translate(title)),
                              consequence: texts.catalog.consequence,
                            },
                          },
                        }),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(issues), (search) => StaffRoute.NetworkIssues.href({ search })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListNetworkIssues.layer,
      ListPictures.layer,
      ListAffectedServers.layer,
      AddNetworkIssue.layer,
      EditNetworkIssue.layer,
      RemoveNetworkIssue.layer,
    ]),
  );
