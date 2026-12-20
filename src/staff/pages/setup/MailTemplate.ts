/** The words of a message, in one language at a time. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import { Draft } from "#domain/Message";
import { TemplateName } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { deliveryLayer, DeliveryPart } from "./Delivery.ts";
import { DraftFields, draftLayers } from "./Drafts.ts";

const group = "mailTemplates";

class GetTemplate extends UiHttpApi.QueryService<GetTemplate>()("staff/GetTemplate", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class SaveDraft extends UiHttpApi.CommandService<SaveDraft>()("staff/SaveDraft", {
  ...commands,
  group,
  endpoint: "save",
}) {}
class ResetDraft extends UiHttpApi.CommandService<ResetDraft>()("staff/ResetDraft", {
  ...commands,
  group,
  endpoint: "reset",
}) {}
class MarkTemplate extends UiHttpApi.CommandService<MarkTemplate>()("staff/MarkTemplate", {
  ...commands,
  group,
  endpoint: "mark",
}) {}

const InLanguage = Schema.Struct({ message: TemplateName, language: Language });

const DraftForm = Form.about("DraftForm", InLanguage, {
  input: Draft,
  command: SaveDraft,
  args: (payload, params) => ({ params, payload }),
});
const ResetButton = Action.make("ResetButton", InLanguage, {
  command: ResetDraft,
  args: (params) => ({ params }),
});
const MarkButton = Action.make("MarkButton", Schema.Struct({ message: TemplateName, disabled: Schema.Boolean }), {
  command: MarkTemplate,
  args: ({ disabled, message }) => ({ params: { message }, payload: { disabled } }),
});

const Message = UiSchema.TaggedEnum({ Reset: {} });

export const MailTemplate = Html.component({
  name: "MailTemplate",
  props: Schema.Struct({ route: StaffRoute.subset(["MailTemplate"]) }),
  /** How often someone went back to the words of wsctl. Each time the form begins anew. */
  model: Schema.Struct({ resets: Schema.Int }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    template: { query: GetTemplate, args: ({ props: { route } }) => ({ params: route.params }) },
  },
})
  .make({
    init: () => ({ resets: 0 }),
    update: { Reset: ({ model: { resets } }) => ({ resets: resets + 1 }) },
    view: (h, { resets }) => {
      const { texts, visit, words } = h.reads;
      const own = texts.setup.mails;
      const { language = words.house } = h.props.route.search;
      return LoadedPage(h, words, h.queries.template, ({ delivery, disabled, drafts, files, message, replaced }) => {
        const subject = { message, language };
        return Page(h, {
          props: { title: texts.templates.title[message] },
          view: (page) =>
            h.section.class("stack").children(
              h.div.class("row-apart").children(
                page.title(h.h1),
                MarkButton(h, {
                  props: {
                    subject: { message, disabled: !disabled },
                    label: disabled ? own.switchOn : own.switchOff,
                  },
                }),
              ),
              disabled && h.p.class("notice notice-warn").children(own.notSent),
              h.nav
                .class("tabs")
                .attr("aria-label", words.messages.common.language)
                .children(
                  Array.map(Language.literals, (each) =>
                    h.a
                      .key(each)
                      .attrs({
                        href: StaffRoute.MailTemplate.href({ params: { message }, search: { language: each } }),
                        lang: each,
                        "aria-current": each === language ? "page" : undefined,
                      })
                      .children(endonyms[each]),
                  ),
                ),
              DraftForm(h, {
                key: `${language} ${resets}`,
                props: { subject, initial: drafts[language] },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return form
                    .root(h.form.class("stack"))
                    .children(
                      DraftFields(
                        h,
                        texts,
                        fields,
                        form.whole,
                        { language, purpose: message },
                        fields.submit(words.messages.common.save),
                      ),
                    );
                },
              }),
              Array.contains(replaced, language) &&
                ResetButton(h, {
                  key: language,
                  props: {
                    subject,
                    label: own.reset,
                    doubt: { question: own.resetQuestion, consequence: texts.catalog.consequence },
                  },
                  onEmit: { Done: () => Message.Reset() },
                }),
              DeliveryPart(h, texts, words, { template: message, delivery, files, limits: visit.site.files.messages }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetTemplate.layer,
      SaveDraft.layer,
      ResetDraft.layer,
      MarkTemplate.layer,
      ...draftLayers,
      deliveryLayer,
    ]),
  );
