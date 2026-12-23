/** Outages and maintenance, as the operator tells about them. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { NetworkIssueInput } from "#domain/Content";
import { NetworkIssueId } from "#domain/Ids";
import { IssueKind, IssueStatus, Priority } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListPictures, newestOf, picturesIn } from "./PictureForm.ts";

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

const AddForm = Form.make("AddForm", {
  input: NetworkIssueInput,
  command: AddNetworkIssue,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", NetworkIssueId, {
  input: NetworkIssueInput,
  command: EditNetworkIssue,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(NetworkIssueInput);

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
      const { announcements, articles, networkIssues: own } = texts.content;
      const { before, edit } = h.props.route.search;
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), Array.empty);

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof NetworkIssueInput.Encoded>) =>
        fields.form(
          fields.translated(fields.cell("title"), { label: announcements.title }),
          fields.translated(fields.cell("body"), {
            label: announcements.body,
            hint: articles.bodyHint,
            rows: 6,
            markdown: picturesIn(texts, words, newestOf(h.queries.pictures)),
          }),
          fields.select(fields.cell("kind"), {
            label: own.kind,
            options: Array.map(IssueKind.literals, (value) => ({ value, label: vocabulary.issueKind[value] })),
          }),
          fields.select(fields.cell("status"), {
            label: own.status,
            options: Array.map(IssueStatus.literals, (value) => ({ value, label: vocabulary.issueStatus[value] })),
          }),
          fields.select(fields.cell("priority"), {
            label: own.priority,
            options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
          }),
          Array.isReadonlyArrayNonEmpty(servers) &&
            fields.optionalSelect(fields.cell("serverId"), {
              label: own.server,
              none: own.noServer,
              hint: own.serverHint,
              options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
            }),
          fields.moment(fields.cell("startsAt"), { label: own.startsAt }),
          fields.optionalMoment(fields.cell("endsAt"), { label: own.endsAt, hint: own.endsAtHint }),
          fields.finish(common.save, StaffRoute.NetworkIssues.href()),
        );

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
                            title: {},
                            body: {},
                            kind: "outage",
                            serverId: null,
                            priority: "medium",
                            status: "investigating",
                            startsAt: words.openedAt,
                            endsAt: null,
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (issue) =>
                      EditForm(h, {
                        props: { subject: issue.id, initial: filled(issue) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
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
                    { name: own.status, cell: ({ status }) => IssueBadge(h, words, status) },
                    { name: own.startsAt, needsName: true, cell: ({ startsAt }) => Moment(h, words, startsAt) },
                    {
                      name: own.endsAt,
                      needsName: true,
                      cell: ({ endsAt }) => endsAt !== null && Moment(h, words, endsAt),
                    },
                    {
                      name: null,
                      cell: ({ id, title }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "plain",
                            doubt: {
                              question: articles.question(words.translate(title)),
                              consequence: own.consequence,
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
