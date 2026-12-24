/** What is asked about an outage or planned work, what is told of it next, and whom that reaches. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { type Wording, Words } from "#components/Words";
import { AudienceQuery } from "#domain/IssueRecords";
import type { IssueUpdateInput, NetworkIssueEdit } from "#domain/NetworkIssues";
import type { PictureView } from "#domain/Pictures";
import type { ServerView } from "#domain/Servers";
import { IssueKind, IssueStatus, Priority, ServerPart } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { picturesIn } from "./PictureForm.ts";

/** Not everyone who writes the news may see the servers. Others leave what is chosen as it is. */
export class ListAffectedServers extends UiHttpApi.QueryService<ListAffectedServers>()("staff/ListAffectedServers", {
  ...queries,
  group: "setup",
  endpoint: "servers",
}) {}

class CountAudience extends UiHttpApi.QueryService<CountAudience>()("staff/CountAudience", {
  ...queries,
  group: "staffContent",
  endpoint: "networkIssueAudience",
}) {}

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** The fields for what an issue is about, but its title. */
export const issueFields = <M, Whole extends object>(
  { texts, words }: Reads,
  fields: Fields.Fields<M, Whole>,
  issue: Form.Cell<typeof NetworkIssueEdit.Encoded, Whole>,
  servers: ReadonlyArray<ServerView>,
) => {
  const { networkIssues: own } = texts.content;
  const { vocabulary } = words.messages;
  return [
    fields.select(Form.at(issue, "kind"), {
      label: own.kind,
      options: Array.map(IssueKind.literals, (value) => ({ value, label: vocabulary.issueKind[value] })),
    }),
    Array.isReadonlyArrayNonEmpty(servers) &&
      fields.optionalSelect(Form.at(issue, "serverId"), {
        label: own.server,
        none: own.noServer,
        options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
      }),
    fields.moment(Form.at(issue, "startsAt"), { label: own.startsAt }),
    fields.select(Form.at(issue, "priority"), {
      label: own.priority,
      options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
    }),
  ] as const;
};

/** What of the server is affected. */
export const partsField = <M, Whole extends object>(
  { texts, words }: Reads,
  fields: Fields.Fields<M, Whole>,
  issue: Form.Cell<typeof NetworkIssueEdit.Encoded, Whole>,
) =>
  fields.checks(Form.at(issue, "parts"), {
    label: texts.content.networkIssues.parts,
    options: Array.map(ServerPart.literals, (value) => ({
      value,
      label: words.messages.vocabulary.serverPart[value],
    })),
  });

/** How an issue stands from an update on. */
export const standingFields = <M, Whole extends object>(
  { texts, words }: Reads,
  fields: Fields.Fields<M, Whole>,
  update: Form.Cell<typeof IssueUpdateInput.Encoded, Whole>,
) => {
  const { networkIssues: own } = texts.content;
  const { status } = update.value;
  return [
    fields.select(Form.at(update, "status"), {
      label: own.status,
      options: Array.map(IssueStatus.literals, (value) => ({
        value,
        label: words.messages.vocabulary.issueStatus[value],
      })),
    }),
    fields.optionalMoment(Form.at(update, "endsAt"), { label: status === "resolved" ? own.endsAt : own.expected }),
    status !== "resolved" && fields.optionalMoment(Form.at(update, "nextAt"), { label: own.nextAt }),
  ] as const;
};

/** What an update says. */
export const wordsField = <M, Whole extends object>(
  { texts, words }: Reads,
  fields: Fields.Fields<M, Whole>,
  update: Form.Cell<typeof IssueUpdateInput.Encoded, Whole>,
  pictures: ReadonlyArray<PictureView>,
) =>
  fields.translated(Form.at(update, "body"), {
    label: texts.content.announcements.body,
    rows: 6,
    markdown: picturesIn(texts, words, pictures),
  });

/** Whom a mail about an issue reaches: how many in which language, or only how many. */
export const Audience = Html.component({
  name: "Audience",
  props: Schema.Struct({ asked: AudienceQuery, isBrief: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { audience: { query: CountAudience, args: ({ props: { asked: query } }) => ({ query }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { networkIssues: own } = texts.content;
      const { campaigns, titles } = texts;
      const { asked, isBrief } = h.props;
      const { serverId } = asked;
      if (isBrief) {
        const recipients = Option.map(AsyncResult.value(h.queries.audience), (found) => found.recipients);
        return h.div
          .attr("role", "status")
          .children(
            Option.isSome(recipients) &&
              Effects(h, words, [{ icon: "mail", name: own.mails, end: format.number(recipients.value) }]),
          );
      }
      return Part(
        h,
        {
          title: campaigns.recipients,
          more:
            serverId !== undefined &&
            visit.sees("Services") &&
            h.a.attr("href", StaffRoute.Services.href({ search: { serverId } })).children(titles.Services),
        },
        Loaded(h, words, h.queries.audience, ({ languages }) =>
          Array.isReadonlyArrayEmpty(languages)
            ? h.p.class("faint").children(campaigns.nobody)
            : Lines(
                h,
                campaigns.recipients,
                Array.map(languages, ({ language, recipients }) => ({
                  key: language,
                  name: format.language(language),
                  end: h.span.class("number").children(format.number(recipients)),
                })),
              ),
        ),
      );
    },
  })
  .pipe(Component.provide(CountAudience.layer));

/** Whether an update goes out by mail. */
export const mailField = <M, Whole extends object>(
  { texts }: Reads,
  fields: Fields.Fields<M, Whole>,
  update: Form.Cell<typeof IssueUpdateInput.Encoded, Whole>,
) => fields.checkbox(Form.at(update, "isMailed"), { label: texts.content.networkIssues.isMailed });
