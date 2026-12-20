import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { OwnTemplateInput } from "#domain/Templates";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { blankDraft, draftLayers } from "./Drafts.ts";
import { NameFields, Opened, TextFields } from "./OwnTemplateForm.ts";

class AddTemplate extends UiHttpApi.CommandService<AddTemplate>()("staff/AddTemplate", {
  ...commands,
  group: "mailTemplates",
  endpoint: "add",
}) {}

const AddForm = Form.make("AddForm", {
  input: OwnTemplateInput,
  command: AddTemplate,
  args: (payload) => ({ payload }),
});

const { OwnTemplate: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Chosen: { language: Language }, Added: { id: TemplateId } });

export const NewOwnTemplate = Html.component({
  name: "NewOwnTemplate",
  props: Schema.Struct({ route: StaffRoute.subset(["NewOwnTemplate"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ language: null }),
    update: {
      Chosen: (_, { language }) => ({ language }),
      // There it gets its files.
      Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h, { language }) => {
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.NewOwnTemplate },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.setup.ownTemplates.intro }),
            AddForm(h, {
              props: {
                subject: null,
                initial: { name: "", topic: "Customer", drafts: { [words.house]: blankDraft } },
              },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return form.root(h.form.class("stack stack-l")).children(
                  NameFields(h, texts, fields, true),
                  TextFields(h, texts, words, {
                    form,
                    fields,
                    language: language ?? words.house,
                    onSelect: (chosen) => Message.Chosen({ language: chosen }),
                  }),
                  fields.finish(words.messages.common.save, StaffRoute.OwnTemplates.href()),
                );
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([AddTemplate.layer, ...draftLayers]));
