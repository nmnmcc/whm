/** An outage or planned work: what was told of it and whom that reached, what else happened meanwhile, and what is told next. */
import { Array, DateTime, Number, Option, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Prose } from "#components/Prose";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Day, Facts, Moment, Status } from "#components/Show";
import { IssueBadge, TicketBadge } from "#components/Status";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { NetworkIssueId } from "#domain/Ids";
import { IssueMailState, type NetworkIssueDetail } from "#domain/IssueRecords";
import { IssueSummaryInput, IssueUpdateInput, NetworkIssueEdit } from "#domain/NetworkIssues";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  Audience,
  issueFields,
  ListAffectedServers,
  mailField,
  partsField,
  standingFields,
  wordsField,
} from "./IssueForms.ts";
import { ListPictures, newestOf, picturesIn } from "./PictureForm.ts";

class ReadNetworkIssue extends UiHttpApi.QueryService<ReadNetworkIssue>()("staff/ReadNetworkIssue", {
  ...queries,
  group: "staffContent",
  endpoint: "networkIssue",
  // The mails are on their way, and others work on it too.
  refetchInterval: "1 minute",
}) {}
class EditNetworkIssue extends UiHttpApi.CommandService<EditNetworkIssue>()("staff/EditNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "editNetworkIssue",
}) {}
class TellOfNetworkIssue extends UiHttpApi.CommandService<TellOfNetworkIssue>()("staff/TellOfNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "tellOfNetworkIssue",
}) {}
class SummarizeNetworkIssue extends UiHttpApi.CommandService<SummarizeNetworkIssue>()("staff/SummarizeNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "summarizeNetworkIssue",
}) {}
class RemoveNetworkIssue extends UiHttpApi.CommandService<RemoveNetworkIssue>()("staff/RemoveNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "removeNetworkIssue",
}) {}

const EditForm = Form.about("EditNetworkIssueForm", NetworkIssueId, {
  input: NetworkIssueEdit,
  command: EditNetworkIssue,
  args: (payload, id) => ({ params: { id }, payload }),
});
const TellForm = Form.about("TellForm", NetworkIssueId, {
  input: IssueUpdateInput,
  command: TellOfNetworkIssue,
  args: (payload, id) => ({ params: { id }, payload }),
});
const SummaryForm = Form.about("SummaryForm", NetworkIssueId, {
  input: IssueSummaryInput,
  command: SummarizeNetworkIssue,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(NetworkIssueEdit);

const Menu = More.make("NetworkIssueMenu", NetworkIssueId, {
  remove: More.doing({
    command: RemoveNetworkIssue,
    needs: "content.delete",
    args: (id: NetworkIssueId) => ({ params: { id } }),
    backTo: () => StaffRoute.NetworkIssues.href(),
  }),
});

/** Since when a server answers again, if it does and has not all the time. */
const recoveredAt = ({ server, startsAt }: NetworkIssueDetail): Option.Option<DateTime.Utc> =>
  Option.fromNullOr(server).pipe(
    Option.filter(({ answers }) => Array.every(answers, ({ isAnswering }) => isAnswering)),
    Option.flatMap(({ answers }) => Array.last(Array.sort(Array.map(answers, Struct.get("since")), DateTime.Order))),
    Option.filter((since) => DateTime.isGreaterThan(since, startsAt)),
  );

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const NetworkIssue = Html.component({
  name: "NetworkIssue",
  props: Schema.Struct({ route: StaffRoute.subset(["NetworkIssue"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    issue: { query: ReadNetworkIssue, args: ({ props: { route } }) => ({ params: route.params }) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
    servers: { query: ListAffectedServers, args: ({ reads: { visit } }) => (visit.may("settings") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(Close.make({ name: "do" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { announcements, networkIssues: own } = texts.content;
      const { campaigns, catalog, setup, titles } = texts;
      const { params, search } = h.props.route;
      const { id } = params;
      const back = StaffRoute.NetworkIssue.href({ params });
      const at = (what: NonNullable<typeof search.do>) =>
        StaffRoute.NetworkIssue.href({ params, search: { do: what } });
      const pictures = newestOf(h.queries.pictures);
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), Array.empty);
      const Saved = { Sent: () => Message.Saved() };

      /** The form for what is told next. If it closes the issue, that is not asked again. */
      const telling = (issue: NetworkIssueDetail, initial: typeof IssueUpdateInput.Encoded, isClosing: boolean) =>
        TellForm(h, {
          props: { subject: id, initial },
          onEmit: Saved,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { whole } = form;
            return fields.form(
              isClosing
                ? fields.optionalMoment(fields.cell("endsAt"), { label: own.endsAt })
                : h.div
                    .class("form-pairs")
                    .children(h.div.class("stack").children(...standingFields(h.reads, fields, whole))),
              wordsField(h.reads, fields, whole, pictures),
              mailField(h.reads, fields, whole),
              whole.value.isMailed &&
                Audience(h, {
                  props: {
                    asked: {
                      kind: issue.kind,
                      issueId: id,
                      ...(issue.serverId === null ? {} : { serverId: issue.serverId }),
                    },
                    isBrief: true,
                  },
                }),
              isClosing ? fields.finish(own.close, back) : fields.submit(own.publish),
            );
          },
        });

      const editing = (issue: NetworkIssueDetail) =>
        EditForm(h, {
          props: { subject: id, initial: filled(issue) },
          onEmit: Saved,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.translated(fields.cell("title"), { label: announcements.title }),
              ...issueFields(h.reads, fields, form.whole, servers),
              partsField(h.reads, fields, form.whole),
              fields.finish(common.save, back),
            );
          },
        });

      const summarizing = ({ summary }: NetworkIssueDetail) =>
        SummaryForm(h, {
          props: {
            subject: id,
            initial: {
              body: summary?.body ?? {},
              measures: summary?.measures ?? [],
              isPublished: summary !== null && summary.publishedAt !== null,
            },
          },
          onEmit: Saved,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.translated(fields.cell("body"), {
                label: announcements.body,
                rows: 6,
                markdown: picturesIn(texts, words, pictures),
              }),
              fields.entries(fields.cell("measures"), {
                label: own.measures,
                add: own.addMeasure,
                blank: { name: {}, day: words.today, isDone: false },
                entry: (measure) =>
                  h.div
                    .class("stack")
                    .children(
                      fields.translated(Form.at(measure, "name"), { label: own.measure }),
                      fields.day(Form.at(measure, "day"), { label: own.day }),
                      fields.checkbox(Form.at(measure, "isDone"), { label: own.isDone }),
                    ),
              }),
              fields.checkbox(fields.cell("isPublished"), { label: own.isPublished }),
              fields.finish(common.save, back),
            );
          },
        });

      return LoadedPage(h, words, h.queries.issue, (issue) => {
        const { endsAt, failures, kind, mails, nextAt, parts, priority, server, stage, startsAt } = issue;
        const { status, summary, tickets, updates } = issue;
        const title = translate(issue.title);
        const isOver = stage === "over";
        const now = AsyncResult.isSuccess(h.queries.issue)
          ? DateTime.makeUnsafe(h.queries.issue.timestamp)
          : words.openedAt;
        const wasMailed = Number.sumAll(Record.values(mails)) > 0;
        const blank = {
          status: status ?? "investigating",
          body: {},
          endsAt,
          nextAt,
          // Whoever was told that something is wrong is told that it is over.
          isMailed: status === null || Array.some(updates, ({ mailed }) => mailed > 0),
        } as const;
        const fronts = {
          close: {
            name: own.close,
            form: () =>
              telling(
                issue,
                { ...blank, status: "resolved", endsAt: Option.getOrElse(recoveredAt(issue), () => now), nextAt: null },
                true,
              ),
          },
          edit: { name: own.edit, form: () => editing(issue) },
          summary: { name: own.summary, form: () => summarizing(issue) },
          tell: { name: own.next, form: () => telling(issue, blank, false) },
        } as const;
        // Whoever comes back to the address finds what is over closed.
        const front = search.do === undefined || (search.do === "close" && isOver) ? null : fronts[search.do];

        return Page(h, {
          props: { title },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: status === null ? Status(h, "quiet", own.draft) : IssueBadge(h, words, status),
                actions: [
                  status !== null &&
                    !isOver &&
                    Opening(h, { key: "close", props: { label: own.close, href: at("close"), look: "side" } }),
                  isOver &&
                    summary === null &&
                    Opening(h, { key: "summary", props: { label: own.summary, href: at("summary"), look: "side" } }),
                  Opening(h, { key: "edit", props: { label: own.edit, href: at("edit"), look: "side" } }),
                  Menu(h, {
                    props: {
                      subject: id,
                      entries: More.possible([
                        isOver && visit.may("content.change") && { label: own.next, icon: "add", href: at("tell") },
                        visit.may("content.change") && {
                          label: titles.NewAnnouncement,
                          icon: "add",
                          href: StaffRoute.NewAnnouncement.href({ search: { networkIssue: id } }),
                        },
                        summary !== null &&
                          visit.may("content.change") && { label: own.summary, icon: "edit", href: at("summary") },
                        {
                          name: "remove",
                          label: common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: catalog.question(title), consequence: catalog.consequence },
                        },
                      ]),
                    },
                  }),
                ],
              }),
              Figures(h, [
                [own.kind, vocabulary.issueKind[kind]],
                [
                  own.server,
                  server === null
                    ? null
                    : visit.sees("Server")
                      ? h.a.attr("href", StaffRoute.Server.href({ params: { id: server.id } })).children(server.name)
                      : server.name,
                ],
                [own.priority, vocabulary.priority[priority]],
                [own.startsAt, Moment(h, words, startsAt)],
                [
                  setup.servers.lasted,
                  stage === "current" || (isOver && endsAt !== null)
                    ? format.duration(DateTime.distance(startsAt, isOver && endsAt !== null ? endsAt : now))
                    : null,
                ],
                [isOver ? own.endsAt : own.expected, endsAt === null ? null : Moment(h, words, endsAt)],
                [own.nextAt, nextAt === null ? null : Moment(h, words, nextAt)],
              ]),
              Beside(
                h,
                [
                  Array.isReadonlyArrayNonEmpty(parts) &&
                    Part(
                      h,
                      { title: own.parts },
                      Lines(
                        h,
                        own.parts,
                        Array.map(parts, (part) => ({ key: part, name: vocabulary.serverPart[part] })),
                      ),
                    ),
                  wasMailed &&
                    Part(
                      h,
                      { title: own.mails },
                      Facts(
                        h,
                        Array.map(
                          Array.filter(IssueMailState.literals, (state) => mails[state] > 0),
                          (state) => [campaigns.receipts[state], format.number(mails[state])] as const,
                        ),
                      ),
                    ),
                  Array.isReadonlyArrayNonEmpty(failures) &&
                    Part(
                      h,
                      { title: setup.servers.failures },
                      Lines(
                        h,
                        setup.servers.failures,
                        Array.map(failures, (failure) => ({
                          key: failure.id,
                          name: vocabulary.task[failure.task],
                          about: failure.subject,
                          href: StaffRoute.Failure.href({ params: { id: failure.id } }),
                          end: Moment(h, words, failure.createdAt),
                        })),
                      ),
                    ),
                  Array.isReadonlyArrayNonEmpty(tickets) &&
                    Part(
                      h,
                      { title: titles.Tickets },
                      Lines(
                        h,
                        titles.Tickets,
                        Array.map(tickets, (ticket) => ({
                          key: ticket.id,
                          name: ticket.subject,
                          about: ticket.number,
                          href: StaffRoute.Ticket.href({ params: { id: ticket.id } }),
                          end: TicketBadge(h, words, ticket.status),
                        })),
                      ),
                    ),
                ],
                summary !== null &&
                  Part(
                    h,
                    {
                      title: own.summary,
                      more: h.span
                        .class("small faint")
                        .children(
                          Array.join(
                            [
                              summary.publishedAt === null ? own.draft : format.day(format.dayOf(summary.publishedAt)),
                              ...(summary.author === null ? [] : [summary.author]),
                            ],
                            " · ",
                          ),
                        ),
                    },
                    h.div.class("reading").children(Prose(h, translate(summary.body))),
                    Array.isReadonlyArrayNonEmpty(summary.measures) &&
                      Rows(h, words, {
                        rows: summary.measures,
                        key: ({ day, name }) => `${day} ${translate(name)}`,
                        columns: [
                          { name: own.measure, cell: ({ name }) => translate(name) },
                          { name: own.day, cell: ({ day }) => Day(h, words, day) },
                          {
                            name: own.isDone,
                            cell: ({ isDone }) => (isDone ? Status(h, "good", own.isDone) : "–"),
                          },
                        ],
                      }),
                  ),
                Array.isReadonlyArrayNonEmpty(updates) &&
                  Part(
                    h,
                    { title: own.course },
                    h.ol
                      .class("updates")
                      .children(
                        ...Array.map(updates, ({ author, body, id: key, mailed, postedAt, status: told }) =>
                          h.li
                            .key(key)
                            .children(
                              Moment(h, words, postedAt),
                              h.h3(vocabulary.issueStatus[told]),
                              h.div.children(Prose(h, translate(body))),
                              (author !== null || mailed > 0) &&
                                h.p
                                  .class("small faint")
                                  .children(
                                    Array.join(
                                      [
                                        ...(author === null ? [] : [author]),
                                        ...(mailed > 0 ? [`${own.mailed}: ${format.number(mailed)}`] : []),
                                      ],
                                      " · ",
                                    ),
                                  ),
                            ),
                        ),
                      ),
                  ),
                !isOver &&
                  visit.may("content.change") &&
                  Part(
                    h,
                    { title: own.next },
                    // What was told is no longer in the way of what comes next.
                    h.div.key(`${updates.length}`).children(telling(issue, blank, false)),
                  ),
              ),
              Front(h, {
                props: { name: "do", title: front?.name ?? null },
                slots: { form: front === null ? null : h.div.key(search.do ?? "none").children(front.form()) },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      Close.layer,
      ReadNetworkIssue.layer,
      ListPictures.layer,
      ListAffectedServers.layer,
      EditNetworkIssue.layer,
      TellOfNetworkIssue.layer,
      SummarizeNetworkIssue.layer,
      RemoveNetworkIssue.layer,
    ]),
  );
