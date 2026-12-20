/** A mail to one customer or to many. Who gets it is counted before it is sent. */
import { Array, Equal, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { idle, Outcome, Submit } from "#components/Submission";
import { Words } from "#components/Words";
import { type Audience, Mailing } from "#domain/Mailings";
import { Attempt, Rendition } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListGroups } from "./Groups.ts";
import { blankDraft, Writing, writingLayers } from "./Writing.ts";

const group = "mailings";

class CountMailing extends UiHttpApi.CommandService<CountMailing>()("staff/CountMailing", {
  ...commands,
  group,
  endpoint: "count",
  // It only asks.
  invalidates: () => [],
}) {}
class SendMailing extends UiHttpApi.CommandService<SendMailing>()("staff/SendMailing", {
  ...commands,
  group,
  endpoint: "send",
}) {}
class PreviewMailing extends UiHttpApi.CommandService<PreviewMailing>()("staff/PreviewMailing", {
  ...commands,
  group,
  endpoint: "preview",
  invalidates: () => [],
}) {}
/** The products and servers whose customers can be written to. */
class ListPlaces extends UiHttpApi.QueryService<ListPlaces>()("staff/ListMailingPlaces", {
  ...queries,
  group: "staffServices",
  endpoint: "places",
}) {}

type Typed = typeof Mailing.Encoded;
type TypedAudience = typeof Audience.Encoded;
type Kind = TypedAudience["_tag"];

const MailingForm = Form.make("MailingForm", {
  input: Mailing,
  command: CountMailing,
  args: (payload) => ({ payload }),
});

const PreviewButton = Action.make("PreviewButton", Attempt, {
  command: PreviewMailing,
  args: (payload) => ({ payload }),
});
const SendButton = Action.make("SendButton", Mailing, {
  command: SendMailing,
  args: (payload) => ({ payload }),
});

const blankAudience = (kind: Kind): TypedAudience => (kind === "Everyone" ? { _tag: kind } : { _tag: kind, id: "" });

const read = Schema.decodeOption(Mailing);

const Values = Schema.toEncoded(Mailing);

const Message = UiSchema.TaggedEnum({
  Counted: { customers: Schema.Int, values: Values },
  Focused: {},
  Previewed: { attempt: Attempt, rendition: Rendition },
  Sent: { customers: Schema.Int },
  Restarted: {},
});

const Answer = Html.ref("Answer", "div");

export const Mailings = Html.component({
  name: "Mailings",
  props: Schema.Struct({ route: StaffRoute.subset(["Mailings"]) }),
  model: Schema.Struct({
    /** What was counted last. It says nothing any more once something else is in the form. */
    counted: Schema.NullOr(Schema.Struct({ customers: Schema.Int, values: Values })),
    previewed: Schema.NullOr(Schema.Struct({ attempt: Attempt, rendition: Rendition })),
    /** How many customers the last mail went to, as long as no other is written. */
    sent: Schema.NullOr(Schema.Int),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListGroups, args: () => ({}) },
    places: { query: ListPlaces, args: ({ reads: { visit } }) => (visit.sees("Services") ? {} : undefined) },
  },
})
  .make({
    init: () => ({ counted: null, previewed: null, sent: null }),
    update: {
      // The answer stands below the form, where the next step is.
      Counted: ($, { customers, values }) =>
        $.set({ ...$.model, counted: { customers, values } }).run(HtmlCommand.focus(Answer, () => Message.Focused())),
      Focused: ($) => $.model,
      Previewed: ($, { attempt, rendition }) => ({ ...$.model, previewed: { attempt, rendition } }),
      Sent: (_, { customers }) => ({ counted: null, previewed: null, sent: customers }),
      Restarted: () => ({ counted: null, previewed: null, sent: null }),
    },
    view: (h, { counted, previewed, sent }) => {
      const { texts, visit, words } = h.reads;
      const { mailing: own } = texts.customers;
      const { count } = words.format;
      const { customer } = h.props.route.search;

      const kinds: ReadonlyArray<Kind> = [
        "Everyone",
        "Group",
        ...(visit.sees("Services") ? (["Product", "Server"] as const) : []),
        "Customer",
      ];
      const initial: Typed = {
        audience: customer === undefined ? blankAudience("Everyone") : { _tag: "Customer", id: customer },
        draft: { [words.house]: blankDraft },
        isMarketing: false,
      };

      const writing = MailingForm(h, {
        props: { subject: null, initial },
        onEmit: { Sent: ({ result, values }) => Message.Counted({ customers: result.customers, values }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const audience = fields.cell("audience");
          const draft = fields.cell("draft");
          const kind = audience.value._tag;
          const chosen: Form.Cell<string, Typed> = {
            path: `${audience.path}.id`,
            value: "id" in audience.value ? audience.value.id : "",
            set: (id) => audience.set(kind === "Everyone" ? { _tag: kind } : { _tag: kind, id }),
          };
          const choiceOf = {
            Everyone: () => null,
            Customer: () => CustomerField(h, { texts, words }, form, chosen, { label: own.to.Customer }),
            Group: () =>
              Loaded(h, words, h.queries.groups, (groups) =>
                fields.select(chosen, {
                  label: own.to.Group,
                  options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
                }),
              ),
            Product: () =>
              Loaded(h, words, h.queries.places, ({ products }) =>
                fields.select(chosen, {
                  label: own.to.Product,
                  options: Array.map(products, ({ id, name }) => ({ value: id, label: words.translate(name) })),
                }),
              ),
            Server: () =>
              Loaded(h, words, h.queries.places, ({ servers }) =>
                fields.select(chosen, {
                  label: own.to.Server,
                  options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
                }),
              ),
          };

          const isCounted = counted !== null && Equal.equals(counted.values, form.whole.value);
          return h.div.class("stack-l stack").children(
            fields.form(
              fields.select(
                { path: `${audience.path}._tag`, value: kind, set: (next) => audience.set(blankAudience(next)) },
                {
                  label: own.audience,
                  hint: own.closedHint,
                  options: Array.map(kinds, (value) => ({ value, label: own.to[value] })),
                },
              ),
              choiceOf[kind](),
              fields.checkbox(fields.cell("isMarketing"), { label: own.marketing, hint: own.marketingHint }),
              ...Writing(h, texts, words, form, fields, draft, (language, attempt) =>
                h.div.class("stack").children(
                  PreviewButton(h, {
                    key: language,
                    props: { subject: attempt, label: own.preview },
                    onEmit: { Done: ({ result }) => Message.Previewed({ attempt, rendition: result }) },
                  }),
                  Option.match(
                    Option.filter(Option.fromNullOr(previewed), (shown) => Equal.equals(shown.attempt, attempt)),
                    {
                      onNone: () => null,
                      onSome: ({ rendition }) =>
                        h.div
                          .class("notice stack")
                          .children(
                            h.p.class("faint small").children(own.previewNote),
                            h.p(h.strong.attr("lang", language).children(rendition.subject)),
                            h.div.class("written").attr("lang", language).children(rendition.text),
                          ),
                    },
                  ),
                ),
              ),
              h.div.class("stack").children(
                // What came of it stands below, and nothing was saved.
                Outcome(h, words, form.submission._tag === "Done" ? idle : form.submission),
                Submit(h, own.check, form.submission),
              ),
            ),
            isCounted &&
              h.div
                .class("notice stack")
                .attr("tabindex", "-1")
                .ref(Answer)
                .children(
                  counted.customers === 0 ? h.p(own.nobody) : h.p(h.strong(own.reach(count(counted.customers)))),
                  counted.customers > 0 &&
                    Option.match(read(counted.values), {
                      onNone: () => null,
                      onSome: (subject) =>
                        SendButton(h, {
                          props: {
                            subject,
                            label: own.send,
                            doubt: {
                              question: own.question(count(counted.customers)),
                              consequence: own.consequence,
                            },
                          },
                          onEmit: { Done: ({ result }) => Message.Sent({ customers: result.customers }) },
                        }),
                    }),
                ),
          );
        },
      });

      return Page(h, {
        props: { title: texts.titles.Mailings },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(own.intro),
            h.div
              .class("outcome")
              .attr("role", "status")
              .children(
                sent !== null &&
                  h.div
                    .class("notice notice-good stack")
                    .children(
                      h.p(own.sent(count(sent))),
                      h.button
                        .class("button")
                        .attr("type", "button")
                        .on("click", Message.Restarted())
                        .children(own.another),
                    ),
              ),
            sent === null && writing,
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListGroups.layer,
      ListPlaces.layer,
      customerQueries,
      CountMailing.layer,
      SendMailing.layer,
      PreviewMailing.layer,
      ...writingLayers,
    ]),
  );
