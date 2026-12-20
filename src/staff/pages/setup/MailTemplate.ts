/** The words of a message, in one language at a time. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Equal, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Badge } from "#components/Show";
import { Words } from "#components/Words";
import { Language } from "#domain/Language";
import { Draft } from "#domain/Message";
import { TemplateName, usualDelivery } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { deliveryLayer, DeliveryPart } from "./Delivery.ts";
import { DraftFields, draftLayers, LanguageTabs } from "./Drafts.ts";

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
const inLanguage = ({ language, message }: typeof InLanguage.Type) => ({ params: { message, language } });
const marking =
  (disabled: boolean) =>
  ({ message }: typeof InLanguage.Type) => ({ params: { message }, payload: { disabled } });
const Menu = More.make("Menu", InLanguage, {
  on: More.doing({ command: MarkTemplate, args: marking(false) }),
  off: More.doing({ command: MarkTemplate, args: marking(true) }),
  reset: More.doing({ command: ResetDraft, args: inLanguage }),
});

const { MailTemplate: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Chosen: { language: Language }, Done: { name: Schema.String } });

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
    update: {
      Chosen: ($, { language }) =>
        $.run(address.push({ params: $.props.route.params, search: { language } }).pipe(Command.asNoop)),
      Done: ({ model: { resets } }, { name }) => ({ resets: name === "reset" ? resets + 1 : resets }),
    },
    view: (h, { resets }) => {
      const { texts, visit, words } = h.reads;
      const own = texts.setup.mails;
      const { language = words.house } = h.props.route.search;
      return LoadedPage(
        h,
        words,
        h.queries.template,
        ({ delivery, disabled, drafts, files, kind, message, replaced }) => {
          const subject = { message, language };
          const isDelivered = files.length > 0 || !Equal.equals(delivery, usualDelivery);
          return Page(h, {
            props: { title: texts.templates.title[message] },
            view: (page) =>
              h.section.class("stack stack-l").children(
                Head(h, {
                  title: page.title(h.h1),
                  state: disabled && Badge(h, "warn", texts.setup.isOff),
                  about: words.messages.vocabulary.mailKind[kind],
                  actions: [
                    Menu(h, {
                      props: {
                        subject,
                        entries: [
                          ...(Array.contains(replaced, language)
                            ? [
                                {
                                  name: "reset",
                                  label: own.reset,
                                  icon: "undo",
                                  doubt: { question: own.resetQuestion, consequence: texts.catalog.consequence },
                                },
                              ]
                            : []),
                          disabled
                            ? { name: "on", label: own.switchOn, icon: "notifications_active" }
                            : {
                                name: "off",
                                label: own.switchOff,
                                icon: "notifications_off",
                                isBad: true,
                                doubt: { question: own.offQuestion, consequence: own.offConsequence },
                              },
                        ],
                      },
                      onEmit: { Done: ({ name }) => Message.Done({ name }) },
                    }),
                  ],
                }),
                disabled && h.p.class("notice notice-warn").children(Icon(h, "info"), h.span(own.notSent)),
                LanguageTabs(
                  h,
                  words,
                  {
                    language,
                    written: replaced,
                    writtenLabel: own.isOwn,
                    onSelect: (chosen) => Message.Chosen({ language: chosen }),
                  },
                  DraftForm(h, {
                    key: `${language} ${resets}`,
                    props: { subject, initial: drafts[language] },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return form
                        .root(h.form.class("stack"))
                        .children(
                          DraftFields(h, texts, fields, form.whole, { language, purpose: message }),
                          fields.submit(words.messages.common.save),
                        );
                    },
                  }),
                ),
                DeliveryPart(h, texts, words, {
                  template: message,
                  delivery,
                  files,
                  limits: visit.site.files.messages,
                  isOpen: isDelivered,
                }),
              ),
          });
        },
      );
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
