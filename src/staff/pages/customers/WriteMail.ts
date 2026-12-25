/** A mail to one customer, or to some at once. Who gets it is counted before it is sent. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button, LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Outcome, Submit } from "#components/Submission";
import { Words } from "#components/Words";
import type { Addressee as Someone } from "#domain/Job";
import { Language } from "#domain/Language";
import { type Audience, type Belongings, Mailing, Meant, topicOf } from "#domain/Mailings";
import { About, Topic } from "#domain/Message";
import { type Beginning, OwnTemplateInput, TemplateName } from "#domain/Templates";
import { find } from "#domain/Translated";

import { commands, queries } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { blankDraft, draftLayers } from "../setup/Drafts.ts";
import { ListOwnTemplates } from "../setup/OwnTemplates.ts";
import { countLayer, Reached } from "./Reached.ts";
import { Writing } from "./Writing.ts";

const group = "mailings";

class SendMailing extends UiHttpApi.CommandService<SendMailing>()("staff/SendMailing", {
  ...commands,
  group,
  endpoint: "send",
}) {}

class ListBeginnings extends UiHttpApi.QueryService<ListBeginnings>()("staff/ListBeginnings", {
  ...queries,
  group,
  endpoint: "beginnings",
}) {}
class GetBelongings extends UiHttpApi.QueryService<GetBelongings>()("staff/GetBelongings", {
  ...queries,
  group,
  endpoint: "belongings",
}) {}
class KeepTemplate extends UiHttpApi.CommandService<KeepTemplate>()("staff/KeepTemplate", {
  ...commands,
  group: "mailTemplates",
  endpoint: "add",
}) {}

/** The mail, and the message of wsctl whose words it began with, as nothing else tells that. */
const Composed = Schema.Struct({ ...Mailing.fields, begun: Schema.NullOr(TemplateName) });

type Typed = typeof Composed.Encoded;
type TypedAudience = typeof Audience.Encoded;
type Addressee = (typeof Someone)["Encoded"];

/** It is only sent through its button, which asks once more. Until all is there, the button shows what is missing. */
const MailingForm = Form.make("MailingForm", {
  input: Composed,
  command: SendMailing,
  args: (composed) => ({ payload: Struct.omit(composed, ["begun"]) }),
});

const KeepButton = Action.make("KeepButton", OwnTemplateInput, {
  command: KeepTemplate,
  args: (payload) => ({ payload }),
  needs: "settings.change",
});

/** The messages of wsctl with whose words a mail about a topic can begin. */
const Beginnings = Html.component({
  name: "Beginnings",
  props: Schema.Struct({ topic: Topic }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { found: { query: ListBeginnings, args: ({ props: { topic } }) => ({ query: { topic } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ found: p.queries.found }),
});

/** The people and the files of the account that a mail is about, as soon as that is chosen. */
const Belonging = Html.component({
  name: "Belonging",
  props: Schema.Struct({ about: Schema.Option(About) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    found: {
      query: GetBelongings,
      args: ({ props: { about } }) => Option.getOrUndefined(Option.map(about, (payload) => ({ payload }))),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ found: p.queries.found }),
});

/** How a form tells the people of an account apart. */
const keyOf = (one: Addressee) => (one._tag === "Owner" ? "owner" : one.id);

const SendButton = Action.make("SendButton", Mailing, {
  command: SendMailing,
  args: (payload) => ({ payload }),
});

const read = Schema.decodeOption(Mailing);

/** One after the other, they cannot be misunderstood. */
const Step = <M, C extends View.Children<M>>(h: Html.H<M>, index: number, title: string, ...children: C) =>
  h.section
    .class("step stack")
    .children(
      h.h2
        .class("with-icon")
        .children(h.span.class("step-number").attr("aria-hidden", "true").children(`${index}`), title),
      ...children,
    );

/** What the address names, whose customers get the mail. Without anything, one is chosen on the page. */
const given = ({
  customer,
  customers,
  domain,
  invoice,
  orders,
  project,
  service,
}: Extract<StaffRoute, { readonly _tag: "WriteMail" }>["search"]): TypedAudience => {
  if (customers !== undefined && Array.isReadonlyArrayNonEmpty(customers)) return { _tag: "Customers", ids: customers };
  if (orders !== undefined && Array.isReadonlyArrayNonEmpty(orders)) return { _tag: "Orders", ids: orders };
  if (service !== undefined) return { _tag: "Service", id: service };
  if (project !== undefined) return { _tag: "Project", id: project };
  if (domain !== undefined) return { _tag: "Domain", id: domain };
  if (invoice !== undefined) return { _tag: "Invoice", id: invoice };
  return { _tag: "Customer", id: customer ?? "" };
};

const Message = UiSchema.TaggedEnum({
  Chosen: { language: Language },
  Sent: { customers: Schema.Int },
  Restarted: {},
});

export const WriteMail = Html.component({
  name: "WriteMail",
  props: Schema.Struct({ route: StaffRoute.subset(["WriteMail"]) }),
  model: Schema.Struct({
    /** The language whose text is open, if it is not the one of the house. */
    language: Schema.NullOr(Language),
    /** How many customers the last mail went to, as long as no other is written. */
    sent: Schema.NullOr(Schema.Int),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    templates: { query: ListOwnTemplates, args: () => ({}) },
  },
})
  .make({
    init: () => ({ language: null, sent: null }),
    update: {
      Chosen: ($, { language }) => ({ ...$.model, language }),
      Sent: (_, { customers }) => ({ language: null, sent: customers }),
      Restarted: () => ({ language: null, sent: null }),
    },
    view: (h, { language: opened, sent }) => {
      const { texts, visit, words } = h.reads;
      const { mailing: own } = texts.customers;
      const { count, list } = words.format;
      const about = given(h.props.route.search);

      const initial: Typed = {
        audience: about,
        draft: { [words.house]: blankDraft },
        templateId: null,
        isMarketing: false,
        begun: null,
      };
      const writing = MailingForm(h, {
        props: { success: null, subject: null, initial },
        onEmit: { Sent: ({ result }) => Message.Sent({ customers: result.customers }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const audience = fields.cell("audience");
          const draft = fields.cell("draft");
          const topic = topicOf(audience.value._tag);
          const { value: values } = form.whole;
          const matter = Schema.decodeUnknownOption(About)(values.audience);
          const ofAccount = (key: "people" | "files", draw: (found: Belongings) => ReturnType<typeof fields.checks>) =>
            Belonging(h, {
              key,
              props: { about: matter },
              view: ({ found }) =>
                h.div.children(Option.match(AsyncResult.value(found), { onNone: () => null, onSome: draw })),
            });
          const people = ({ people: all }: Belongings) => {
            const usual = Array.map(Array.filter(all, Struct.get("isUsual")), Struct.get("addressee"));
            const ticked: ReadonlyArray<Addressee> =
              ("to" in values.audience ? values.audience.to : undefined) ?? usual;
            return fields.checks(
              {
                path: `${audience.path}.to`,
                value: Array.map(ticked, keyOf),
                // Somebody gets it in any case.
                set: (keys) =>
                  Array.match(
                    Array.filter(Array.map(all, Struct.get("addressee")), (one) => Array.contains(keys, keyOf(one))),
                    {
                      onEmpty: () => values,
                      onNonEmpty: (to) => ({ ...values, audience: { ...values.audience, to } }),
                    },
                  ),
              },
              {
                label: own.people,
                options: Array.map(all, ({ addressee, email, name }) => ({
                  value: keyOf(addressee),
                  label: Array.join(
                    [...(name === null ? [] : [name]), email, ...(addressee._tag === "Owner" ? [own.owner] : [])],
                    " · ",
                  ),
                })),
              },
            );
          };
          const along = ({ files }: Belongings) =>
            fields.checks(
              {
                path: `${audience.path}.files`,
                value: ("files" in values.audience ? values.audience.files : undefined) ?? [],
                set: (ids) => ({ ...values, audience: { ...values.audience, files: ids } }),
              },
              {
                label: own.along,
                options: Array.map(files, ({ id, name, title }) => ({ value: id, label: `${title} · ${name}` })),
              },
            );
          const audienceFields = [
            audience.value._tag === "Customer"
              ? CustomerField(
                  h,
                  { texts, words },
                  form,
                  {
                    path: `${audience.path}.id`,
                    value: audience.value.id,
                    set: (id) => audience.set({ _tag: "Customer", id }),
                  },
                  { label: own.to.Customer },
                )
              : h.p(own.to[audience.value._tag]),
            fields.checkbox(fields.cell("isMarketing"), { label: own.marketing, hint: own.marketingHint }),
            // News go to those who want them, whom nobody chooses.
            !values.isMarketing && ofAccount("people", people),
          ] as const;

          const beginning = Loaded(h, words, h.queries.templates, (all) => {
            const templates = Array.filter(all, (template) => template.topic === topic);
            const begun = Array.findFirst(templates, ({ id }) => id === values.templateId);
            const choice = (beginnings: ReadonlyArray<Beginning>) =>
              fields.optionalSelect<string>(
                {
                  path: "templateId",
                  value: values.templateId ?? values.begun,
                  set: (picked) => {
                    const ownOne = Array.findFirst(templates, ({ id }) => id === picked);
                    const ofWsctl = Array.findFirst(beginnings, ({ message }) => message === picked);
                    return {
                      ...values,
                      templateId: Option.getOrNull(Option.map(ownOne, Struct.get("id"))),
                      begun: Option.getOrNull(Option.map(ofWsctl, Struct.get("message"))),
                      draft: Option.getOrElse(
                        Option.orElse(Option.map(ownOne, Struct.get("drafts")), () =>
                          Option.map(ofWsctl, Struct.get("drafts")),
                        ),
                        () => values.draft,
                      ),
                    };
                  },
                },
                {
                  label: own.template,
                  hint: own.templateHint,
                  none: own.noTemplate,
                  options: [
                    ...Array.map(templates, ({ id, name }) => ({ value: id, label: name })),
                    ...Array.map(beginnings, ({ message }) => ({
                      value: message,
                      label: own.wsctl(texts.templates.title[message]),
                    })),
                  ],
                },
              );
            return h.div.class("stack").children(
              Beginnings(h, {
                props: { topic },
                view: ({ found }) => choice(Option.getOrElse(AsyncResult.value(found), Array.empty<Beginning>)),
              }),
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
          });

          return fields.sections(
            Step(h, 1, own.audience, h.div.class("form").children(...audienceFields)),
            Step(
              h,
              2,
              own.content,
              h.div.class("form").children(beginning),
              Writing(h, texts, words, form, fields, draft, {
                opened,
                onSelect: (language) => Message.Chosen({ language }),
                purpose: topic,
              }),
              Option.match(
                Schema.decodeOption(OwnTemplateInput)({
                  name: find(values.draft, [words.house])?.text.subject ?? "",
                  topic,
                  drafts: values.draft,
                }),
                {
                  onNone: () => null,
                  onSome: (kept) =>
                    h.div.children(
                      KeepButton(h, { props: { subject: kept, label: own.keep, look: "text", success: own.kept } }),
                    ),
                },
              ),
              ofAccount("files", along),
            ),
            Step(
              h,
              3,
              own.sending,
              Reached(h, {
                props: {
                  meant: Schema.decodeOption(Meant)({ audience: values.audience, isMarketing: values.isMarketing }),
                },
              }),
              Option.match(read(values), {
                onNone: () =>
                  h.div
                    .class("stack")
                    .children(
                      Outcome(h, words, form.submission),
                      h.p.class("faint").children(own.unfinished),
                      Submit(h, own.send, form.submission),
                    ),
                onSome: (subject) =>
                  SendButton(h, {
                    props: {
                      subject,
                      label: own.send,
                      look: "main",
                      doubt: { question: own.question, consequence: own.consequence },
                    },
                    onEmit: { Done: ({ result }) => Message.Sent({ customers: result.customers }) },
                  }),
              }),
            ),
          );
        },
      });

      return Page(h, {
        props: { title: texts.titles.WriteMail },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            h.div.attr("role", "status").children(
              sent !== null &&
                h.div.class("notice notice-good stack").children(
                  h.p(sent === 0 ? own.nobody : own.sent(count(sent))),
                  h.div.class("row").children(
                    Button(h, { label: own.another, onPress: Message.Restarted() }),
                    visit.sees("Log") &&
                      LinkButton(h, {
                        label: texts.logs.views.Mail,
                        look: "text",
                        href: StaffRoute.Log.href({ search: { kind: "Mail" } }),
                      }),
                  ),
                ),
            ),
            sent === null && writing,
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      countLayer,
      SendMailing.layer,
      ListOwnTemplates.layer,
      ListBeginnings.layer,
      GetBelongings.layer,
      KeepTemplate.layer,
      ...draftLayers,
    ]),
  );
