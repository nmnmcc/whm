/** How an issue goes on: what was told of it, what is told next, and what was learned. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Prose } from "#components/Prose";
import { Moment } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { NetworkIssueId } from "#domain/Ids";
import { IssueSummaryInput, IssueUpdateInput } from "#domain/NetworkIssues";
import type { PictureView } from "#domain/Pictures";
import { IssueStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListPictures, newestOf, picturesIn } from "./PictureForm.ts";

class ReadNetworkIssue extends UiHttpApi.QueryService<ReadNetworkIssue>()("staff/ReadNetworkIssue", {
  ...queries,
  group: "staffContent",
  endpoint: "networkIssue",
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

/** The fields of what is told next. */
export const updateFields = <M, Whole extends object>(
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  fields: Fields.Fields<M, Whole>,
  update: Form.Cell<typeof IssueUpdateInput.Encoded, Whole>,
  pictures: ReadonlyArray<PictureView>,
) => {
  const { announcements, articles, networkIssues: own } = texts.content;
  return [
    fields.select(Form.at(update, "status"), {
      label: own.status,
      options: Array.map(IssueStatus.literals, (value) => ({
        value,
        label: words.messages.vocabulary.issueStatus[value],
      })),
    }),
    fields.translated(Form.at(update, "body"), {
      label: announcements.body,
      hint: articles.bodyHint,
      rows: 6,
      markdown: picturesIn(texts, words, pictures),
    }),
    fields.optionalMoment(Form.at(update, "endsAt"), { label: own.endsAt }),
    fields.optionalMoment(Form.at(update, "nextAt"), { label: own.nextAt }),
    fields.checkbox(Form.at(update, "isMailed"), { label: own.isMailed }),
  ] as const;
};

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Saved: {} });

export const IssueCourse = Html.component({
  name: "IssueCourse",
  props: Schema.Struct({ id: NetworkIssueId }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: {
    issue: { query: ReadNetworkIssue, args: ({ props: { id } }) => ({ params: { id } }) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Saved()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { announcements, articles, networkIssues: own } = texts.content;
      const { id } = h.props;
      const back = StaffRoute.NetworkIssues.href();
      const pictures = newestOf(h.queries.pictures);
      return Loaded(h, words, h.queries.issue, ({ endsAt, nextAt, status, summary, updates }) =>
        h.div.class("stack stack-l").children(
          TellForm(h, {
            props: {
              subject: id,
              initial: { status: status ?? "investigating", body: {}, endsAt, nextAt, isMailed: true },
            },
            onEmit: { Sent: () => Message.Sent() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.h3(own.next),
                ...updateFields(h.reads, fields, form.whole, pictures),
                fields.finish(common.save, back),
              );
            },
          }),
          Array.isReadonlyArrayNonEmpty(updates) &&
            h.section
              .class("stack")
              .children(
                h.h3(own.course),
                h.ol
                  .class("updates")
                  .children(
                    ...Array.map(updates, ({ body, id: key, postedAt, status: told }) =>
                      h.li
                        .key(key)
                        .children(
                          Moment(h, words, postedAt),
                          h.h4(vocabulary.issueStatus[told]),
                          h.div.children(Prose(h, words.translate(body))),
                        ),
                    ),
                  ),
              ),
          SummaryForm(h, {
            props: {
              subject: id,
              initial: {
                body: summary?.body ?? {},
                measures: summary?.measures ?? [],
                isPublished: summary !== null && summary.publishedAt !== null,
              },
            },
            onEmit: { Sent: () => Message.Sent() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.h3(own.summary),
                fields.translated(fields.cell("body"), {
                  label: announcements.body,
                  hint: articles.bodyHint,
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
                fields.finish(common.save, back, "side"),
              );
            },
          }),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      ReadNetworkIssue.layer,
      ListPictures.layer,
      TellOfNetworkIssue.layer,
      SummarizeNetworkIssue.layer,
    ]),
  );
