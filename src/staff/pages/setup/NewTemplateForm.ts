/** What a new template of the operator's own begins with. What it says is written on its page. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { languages } from "#components/Profile";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { TranslatedDraft } from "#domain/Message";
import { type Beginning, OwnTemplateInput, OwnTemplateView, TemplateKey } from "#domain/Templates";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { blankDraft } from "./Drafts.ts";
import { Beginnings } from "./TemplateParts.ts";

export class AddTemplate extends UiHttpApi.CommandService<AddTemplate>()("staff/AddTemplate", {
  ...commands,
  group: "mailTemplates",
  endpoint: "add",
}) {}

const Input = Schema.Struct({
  ...Struct.pick(OwnTemplateInput.fields, ["name", "topic"]),
  /** Another template whose texts it gets, in every language that has one. */
  copied: Schema.NullOr(Schema.Struct({ from: TemplateKey, drafts: TranslatedDraft })),
  /** The first language that it has a text in, if it begins without one. */
  language: Language,
});

const AddForm = Form.make("AddForm", {
  input: Input,
  command: AddTemplate,
  args: ({ copied, language, name, topic }) => ({
    payload: {
      name,
      topic,
      // Its name is a subject until somebody writes one.
      drafts: copied?.drafts ?? { [language]: { subject: name, body: blankDraft.body } },
    },
  }),
});

const Events = UiSchema.TaggedEnum({ Added: { id: TemplateId } });

export const NewTemplateForm = Html.component({
  name: "NewTemplateForm",
  props: Schema.Struct({ templates: Schema.Array(OwnTemplateView) }),
  model: Schema.Null,
  message: Events,
  events: Events,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) => {
    const { texts, words } = h.reads;
    const own = texts.setup.ownTemplates;
    return AddForm(h, {
      props: {
        subject: null,
        initial: { name: "", topic: "Customer", copied: null, language: words.house },
      },
      onEmit: { Sent: ({ result }) => Events.Added({ id: result }) },
      view: (form) => {
        const fields = Fields.of(h, words, form);
        const { value: values } = form.whole;
        const topic = fields.cell("topic");
        const others = Array.filter(h.props.templates, (template) => template.topic === topic.value);
        const copying = (beginnings: ReadonlyArray<Beginning>) => {
          const known = [
            ...Array.map(others, ({ drafts, id, name }) => ({ from: id, drafts, label: name })),
            ...Array.map(beginnings, ({ drafts, message }) => ({
              from: message,
              drafts,
              label: texts.customers.mailing.wsctl(texts.templates.title[message]),
            })),
          ] as const;
          return fields.optionalSelect<string>(
            {
              path: "copied",
              value: values.copied?.from ?? null,
              set: (picked) => ({
                ...values,
                copied: Option.getOrNull(
                  Option.map(
                    Array.findFirst([...known], ({ from }) => from === picked),
                    Struct.pick(["drafts", "from"]),
                  ),
                ),
              }),
            },
            {
              label: own.copied,
              none: own.blank,
              options: Array.map(known, ({ from, label }) => ({ value: from, label })),
            },
          );
        };
        return fields.form(
          fields.text(fields.cell("name"), { label: own.name }),
          fields.radios(
            // What was chosen to be copied is about something else.
            { ...topic, set: (next) => ({ ...topic.set(next), copied: null }) },
            {
              label: own.topic,
              hint: own.topicHint,
              options: Array.map(OwnTemplateInput.fields.topic.literals, (value) => ({
                value,
                label: own.topics[value],
              })),
            },
          ),
          Beginnings(h, {
            props: { topic: topic.value },
            view: ({ found }) => copying(Option.getOrElse(AsyncResult.value(found), Array.empty<Beginning>)),
          }),
          values.copied === null &&
            fields.select(fields.cell("language"), { label: words.messages.common.language, options: languages }),
          fields.submit(words.messages.common.add),
        );
      },
    });
  },
});
