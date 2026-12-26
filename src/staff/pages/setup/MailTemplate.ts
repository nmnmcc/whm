/** A mail that wsctl sends: its words in one language at a time, what they were before, and how it is sent. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { Language } from "#domain/Language";
import { Draft } from "#domain/Message";
import { TemplateName, type TemplatesChange } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Comparing, comparingLayers } from "./Comparing.ts";
import { DeliveryPart } from "./Delivery.ts";
import { DraftFields, draftLayers, LanguageTabs } from "./Drafts.ts";
import { ChangeTemplates, ListVersions, SaveDraft, usageOf, Versions, writtenBy } from "./TemplateParts.ts";

const group = "mailTemplates";

class GetTemplate extends UiHttpApi.QueryService<GetTemplate>()("staff/GetTemplate", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class ResetDraft extends UiHttpApi.CommandService<ResetDraft>()("staff/ResetDraft", {
  ...commands,
  group,
  endpoint: "reset",
}) {}

const InLanguage = Schema.Struct({ message: TemplateName, language: Language });

const DraftForm = Form.about("DraftForm", InLanguage, {
  input: Draft,
  command: SaveDraft,
  args: (payload, params) => ({ params, payload }),
});
const inLanguage = ({ language, message }: typeof InLanguage.Type) => ({ params: { message, language } });
const changing =
  (change: TemplatesChange["change"]) =>
  ({ message }: typeof InLanguage.Type) => ({ payload: { messages: Array.of(message), change } });
const Menu = More.make("Menu", InLanguage, {
  on: More.doing({ command: ChangeTemplates, args: changing("on") }),
  off: More.doing({ command: ChangeTemplates, args: changing("off") }),
  reset: More.doing({ command: ResetDraft, args: inLanguage }),
});

const Message = UiSchema.TaggedEnum({ Done: { name: Schema.String } });

export const MailTemplate = Html.component({
  name: "MailTemplate",
  props: Schema.Struct({ route: StaffRoute.subset(["MailTemplate"]) }),
  /** How often someone went back to the words of wsctl. Each time the form begins anew. */
  model: Schema.Struct({ resets: Schema.Int }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    template: { query: GetTemplate, args: ({ props: { route } }) => ({ params: route.params }) },
    versions: {
      query: ListVersions,
      args: ({ props: { route } }) => ({ params: { template: route.params.message } }),
    },
  },
})
  .make({
    init: () => ({ resets: 0 }),
    update: {
      Done: ({ model: { resets } }, { name }) => ({ resets: name === "reset" ? resets + 1 : resets }),
    },
    view: (h, { resets }) => {
      const { texts, words } = h.reads;
      const own = texts.setup.mails;
      const { params, search } = h.props.route;
      const { form, language = words.house, version: wanted } = search;
      const at = (next: typeof search) => StaffRoute.MailTemplate.href({ params, search: { language, ...next } });
      const all = AsyncResult.all({ template: h.queries.template, versions: h.queries.versions });
      return LoadedPage(h, words, all, ({ template, versions }) => {
        const { behind, buttons, delivery, disabled, drafts, files, kind, lately, message, originals, replaced } =
          template;
        const isReplaced = Array.contains(replaced, language);
        const compared = form === "compare";
        const former = Array.findFirst(versions, ({ id }) => id === wanted);
        const current = Array.findFirst(versions, (version) => isReplaced && version.language === language);
        return Page(h, {
          props: { title: texts.templates.title[message] },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: disabled && Status(h, "warn", texts.setup.isOff),
                about: compared ? own.comparing : words.messages.vocabulary.mailKind[kind],
                actions: compared
                  ? []
                  : [
                      Menu(h, {
                        props: {
                          subject: { message, language },
                          entries: [
                            isReplaced && {
                              name: "reset",
                              label: own.reset,
                              icon: "undo",
                              doubt: { question: own.reset, consequence: own.resetConsequence },
                            },
                            disabled
                              ? { name: "on", label: own.switchOn, icon: "bell" }
                              : {
                                  name: "off",
                                  label: own.switchOff,
                                  icon: "bell",
                                  isBad: true,
                                  doubt: {
                                    question: own.offQuestion,
                                    consequence: own.offConsequence(words.format.count(lately.sent)),
                                  },
                                },
                          ],
                        },
                        onEmit: { Done: ({ name }) => Message.Done({ name }) },
                      }),
                    ],
              }),
              ...(compared
                ? [
                    Comparing(h, {
                      key: `${language} ${wanted ?? ""}`,
                      props: {
                        template: { _tag: "Message", message },
                        language,
                        ours: drafts[language],
                        theirs: Option.match(former, {
                          onNone: () => originals[language],
                          onSome: ({ draft }) => draft,
                        }),
                        from: {
                          ours: Option.match(current, {
                            onNone: () => own.standard,
                            onSome: (version) => writtenBy(words, version),
                          }),
                          theirs: Option.match(former, {
                            onNone: () => own.standard,
                            onSome: (version) => writtenBy(words, version),
                          }),
                        },
                      },
                    }),
                  ]
                : [
                    Figures(h, usageOf(h, words, texts, lately, versions)),
                    LanguageTabs(
                      h,
                      words,
                      {
                        language,
                        written: replaced,
                        writtenLabel: own.isOwn,
                        open: (chosen) => ({ href: at({ language: chosen }) }),
                      },
                      isReplaced &&
                        h.p
                          .key("compare")
                          .class("notice", Array.contains(behind, language) && "notice-warn")
                          .children(
                            h.span(Array.contains(behind, language) ? own.behindNote : own.isOwn),
                            h.a.attr("href", at({ form: "compare" })).children(own.compare),
                          ),
                      DraftForm(h, {
                        key: `${language} ${resets}`,
                        props: { subject: { message, language }, initial: drafts[language] },
                        view: (draft) => {
                          const fields = Fields.of(h, words, draft);
                          return fields.sections(
                            DraftFields(h, texts, words, fields, draft.whole, {
                              language,
                              purpose: message,
                              record: { button: buttons?.[language] ?? null },
                            }),
                            fields.save(),
                          );
                        },
                      }),
                    ),
                    DeliveryPart(h, {
                      props: {
                        template: message,
                        delivery,
                        files,
                        edit: at({ form: "delivery" }),
                        isOpen: form === "delivery",
                      },
                    }),
                    Versions(h, words, texts, language, versions, ({ id }) => at({ form: "compare", version: id })),
                  ]),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetTemplate.layer,
      ListVersions.layer,
      ResetDraft.layer,
      ChangeTemplates.layer,
      ...comparingLayers,
      ...draftLayers,
    ]),
  );
