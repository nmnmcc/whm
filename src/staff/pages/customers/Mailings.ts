/** A mail to one customer or to many. Who gets it is counted before it is sent. */
import { Array, Equal, Option, pipe, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { idle, Outcome, Submit } from "#components/Submission";
import { Words } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import { type Audience, Mailing, topicOf } from "#domain/Mailings";

import { commands, queries } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { blankDraft, DraftFields, draftLayers } from "../setup/Drafts.ts";
import { ListOwnTemplates } from "../setup/OwnTemplates.ts";
import { ListGroups } from "./Groups.ts";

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

const SendButton = Action.make("SendButton", Mailing, {
  command: SendMailing,
  args: (payload) => ({ payload }),
});

const blankAudience = (kind: Kind): TypedAudience => {
  if (kind === "Everyone") return { _tag: kind };
  return kind === "Orders" ? { _tag: kind, ids: [] } : { _tag: kind, id: "" };
};

const read = Schema.decodeOption(Mailing);

/** The record in the address, whose customer gets the mail. */
const given = ({
  customer,
  domain,
  invoice,
  orders,
  service,
}: Extract<StaffRoute, { readonly _tag: "Mailings" }>["search"]): TypedAudience => {
  if (orders !== undefined && Array.isReadonlyArrayNonEmpty(orders)) return { _tag: "Orders", ids: orders };
  if (service !== undefined) return { _tag: "Service", id: service };
  if (domain !== undefined) return { _tag: "Domain", id: domain };
  if (invoice !== undefined) return { _tag: "Invoice", id: invoice };
  return customer === undefined ? { _tag: "Everyone" } : { _tag: "Customer", id: customer };
};

const Values = Schema.toEncoded(Mailing);

const Message = UiSchema.TaggedEnum({
  Counted: { customers: Schema.Int, values: Values },
  Focused: {},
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
    /** How many customers the last mail went to, as long as no other is written. */
    sent: Schema.NullOr(Schema.Int),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListGroups, args: () => ({}) },
    templates: { query: ListOwnTemplates, args: () => ({}) },
    places: { query: ListPlaces, args: ({ reads: { visit } }) => (visit.sees("Services") ? {} : undefined) },
  },
})
  .make({
    init: () => ({ counted: null, sent: null }),
    update: {
      // The answer stands below the form, where the next step is.
      Counted: ($, { customers, values }) =>
        $.set({ ...$.model, counted: { customers, values } }).run(HtmlCommand.focus(Answer, () => Message.Focused())),
      Focused: ($) => $.model,
      Sent: (_, { customers }) => ({ counted: null, sent: customers }),
      Restarted: () => ({ counted: null, sent: null }),
    },
    view: (h, { counted, sent }) => {
      const { texts, visit, words } = h.reads;
      const { mailing: own } = texts.customers;
      const { count, list } = words.format;
      const about = given(h.props.route.search);

      const offered: ReadonlyArray<Kind> = [
        about._tag,
        "Everyone",
        "Group",
        ...(visit.sees("Services") ? (["Product", "Server"] as const) : []),
        "Customer",
      ];
      const initial: Typed = {
        audience: about,
        draft: { [words.house]: blankDraft },
        templateId: null,
        isMarketing: false,
      };
      /** In the order in which they stand in for one that is missing. */
      const languages = Array.dedupe([words.house, ...Language.literals]);

      const writing = MailingForm(h, {
        props: { success: null, subject: null, initial },
        onEmit: { Sent: ({ result, values }) => Message.Counted({ customers: result.customers, values }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const audience = fields.cell("audience");
          const draft = fields.cell("draft");
          const kind = audience.value._tag;
          const topic = topicOf(kind);
          const chosen: Form.Cell<string, Typed> = {
            path: `${audience.path}.id`,
            value: "id" in audience.value ? audience.value.id : "",
            set: (id) => audience.set(kind === "Everyone" || kind === "Orders" ? audience.value : { _tag: kind, id }),
          };
          const choiceOf = {
            Everyone: () => null,
            Service: () => null,
            Domain: () => null,
            Invoice: () => null,
            Orders: () => null,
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

          const inLanguage = (language: Language) => {
            const typed = draft.value[language];
            if (typed === undefined) return undefined;
            const cell: Form.Cell<typeof typed, Typed> = {
              path: `${draft.path}.${language}`,
              value: typed,
              set: (next) => draft.set({ ...draft.value, [language]: next }),
            };
            return h.fieldset
              .key(language)
              .class("card stack")
              .children(
                h.legend.class("hidden").children(endonyms[language]),
                h.strong(endonyms[language]),
                DraftFields(
                  h,
                  texts,
                  fields,
                  cell,
                  { language, purpose: topic },
                  h.div.children(
                    Struct.keys(draft.value).length > 1 &&
                      form
                        .changes(h.button.class("button button-plain"), draft.set(Struct.omit(draft.value, [language])))
                        .children(own.removeLanguage),
                  ),
                ),
              );
          };

          const isCounted = counted !== null && Equal.equals(counted.values, form.whole.value);
          const { value: values } = form.whole;
          return h.div.class("stack-l stack").children(
            form.root(h.form.class("stack")).children(
              h.div.class("form").children(
                fields.select(
                  {
                    path: `${audience.path}._tag`,
                    value: kind,
                    set: (next) => ({
                      ...values,
                      audience: next === about._tag ? about : blankAudience(next),
                      // A template about something else could not be filled in.
                      templateId: topicOf(next) === topic ? values.templateId : null,
                    }),
                  },
                  {
                    label: own.audience,
                    hint: own.closedHint,
                    options: Array.map(Array.dedupe(offered), (value) => ({ value, label: own.to[value] })),
                  },
                ),
                choiceOf[kind](),
                Loaded(h, words, h.queries.templates, (all) => {
                  const templates = Array.filter(all, (template) => template.topic === topic);
                  const begun = Array.findFirst(templates, ({ id }) => id === values.templateId);
                  return h.div.class("stack").children(
                    templates.length > 0 &&
                      fields.optionalSelect<string>(
                        {
                          path: "templateId",
                          value: values.templateId,
                          set: (chosenId) => ({
                            ...values,
                            templateId: chosenId,
                            draft: Option.match(
                              Array.findFirst(templates, ({ id }) => id === chosenId),
                              { onNone: () => values.draft, onSome: ({ drafts }) => drafts },
                            ),
                          }),
                        },
                        {
                          label: own.template,
                          hint: own.templateHint,
                          none: own.noTemplate,
                          options: Array.map(templates, ({ id, name }) => ({ value: id, label: name })),
                        },
                      ),
                    ...Option.match(begun, {
                      onNone: () => [],
                      onSome: ({ delivery, files }) => {
                        const copies = [...delivery.copies, ...delivery.blindCopies];
                        return [
                          files.length > 0 && h.p(own.files, " ", list(Array.map(files, Struct.get("name")))),
                          copies.length > 0 && h.p(own.copied, " ", list(copies)),
                        ];
                      },
                    }),
                  );
                }),
                fields.checkbox(fields.cell("isMarketing"), { label: own.marketing, hint: own.marketingHint }),
              ),
              ...pipe(
                Array.map(languages, inLanguage),
                Array.filter((each) => each !== undefined),
              ),
              h.div.class("row").children(
                h.span(own.addLanguage),
                ...Array.map(
                  Array.filter(languages, (language) => draft.value[language] === undefined),
                  (language) =>
                    form
                      .changes(
                        h.button.class("button button-plain").key(language),
                        draft.set({ ...draft.value, [language]: blankDraft }),
                      )
                      .attr("lang", language)
                      .children(endonyms[language]),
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
          h.section.class("stack").children(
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
      ListOwnTemplates.layer,
      ...draftLayers,
    ]),
  );
