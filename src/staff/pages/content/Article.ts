/** An article of the help, one language at a time: its text, how far it is translated, and what waits to be published. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Beside, Head, Part } from "#components/Record";
import { Facts, Moment, Status, Tag } from "#components/Show";
import { Rows } from "#components/Table";
import { Unfold } from "#components/Unfold";
import { type ViewLink, Views, Within } from "#components/Views";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { ArticleCounts, type ArticleTranslation } from "#domain/Content";
import { ArticleId } from "#domain/Ids";
import { endonyms, type Language } from "#domain/Language";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { translationMoods } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Published, readyIn } from "./ArticleFields.ts";
import { ArticleSettingsPart, OriginalText, SettleArticle } from "./ArticleOriginal.ts";
import { InLanguage, TranslationFigures, TranslationText, WriteArticle } from "./ArticleTranslation.ts";
import { ListPictures, newestOf, PictureForm } from "./PictureForm.ts";
import { ListCategories, ListDownloads, shareOf } from "./Sections.ts";

class GetArticle extends UiHttpApi.QueryService<GetArticle>()("staff/GetArticle", {
  ...queries,
  group: "staffContent",
  endpoint: "article",
}) {}
class PublishArticle extends UiHttpApi.CommandService<PublishArticle>()("staff/PublishArticle", {
  ...commands,
  group: "staffContent",
  endpoint: "publishArticle",
}) {}
class RemoveArticle extends UiHttpApi.CommandService<RemoveArticle>()("staff/RemoveArticle", {
  ...commands,
  group: "staffContent",
  endpoint: "removeArticle",
}) {}
class RemoveArticleText extends UiHttpApi.CommandService<RemoveArticleText>()("staff/RemoveArticleText", {
  ...commands,
  group: "staffContent",
  endpoint: "removeArticleText",
}) {}
class UndoArticleText extends UiHttpApi.CommandService<UndoArticleText>()("staff/UndoArticleText", {
  ...commands,
  group: "staffContent",
  endpoint: "undoArticleText",
}) {}
class SetCounts extends UiHttpApi.CommandService<SetCounts>()("staff/SetArticleCounts", {
  ...commands,
  group: "staffContent",
  endpoint: "setArticleCounts",
}) {}

const CountsForm = Form.about("CountsForm", ArticleId, {
  input: ArticleCounts,
  command: SetCounts,
  args: (payload, id) => ({ params: { id }, payload }),
});

const UndoButton = Action.make("UndoButton", InLanguage, {
  command: UndoArticleText,
  args: (params) => ({ params }),
});

const ArticleMenu = More.make("ArticleMenu", InLanguage, {
  publish: More.doing({ command: PublishArticle, args: ({ id }) => ({ params: { id } }) }),
  removeText: More.doing({
    command: RemoveArticleText,
    needs: "content.delete",
    args: (params) => ({ params }),
    leadsTo: (_, { id }) => StaffRoute.Article.href({ params: { id } }),
  }),
  remove: More.doing({
    command: RemoveArticle,
    needs: "content.delete",
    args: ({ id }) => ({ params: { id } }),
    backTo: () => StaffRoute.Articles.href(),
  }),
});

export const Article = Html.component({
  name: "Article",
  props: Schema.Struct({ route: StaffRoute.subset(["Article"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    article: { query: GetArticle, args: ({ props }) => ({ params: props.route.params }) },
    categories: { query: ListCategories, args: () => ({}) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
    downloads: { query: ListDownloads, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { articles: own } = texts.content;
      const { products, translations: names } = texts.catalog;
      return LoadedPage(h, words, h.queries.article, (article) => {
        const { id, readers, title, translations, useful, useless, views } = article;
        const votes = useful + useless;
        const name = words.translate(title);
        const original = Option.match(
          Array.findFirst(translations, ({ state }) => state === "original"),
          { onNone: () => words.house, onSome: Struct.get("language") },
        );
        const language = h.props.route.search.language ?? original;
        const shown = Array.findFirst(translations, (one) => one.language === language);
        const written = Array.filter(translations, ({ state }) => state !== "missing");
        const missing = Array.filter(translations, ({ state }) => state === "missing");
        const isNew = Array.some(missing, (one) => one.language === language);
        const drafts = Array.filter(translations, ({ draft }) => draft !== null);
        const isLate = Array.some(translations, ({ state }) => state === "outdated");
        const at = (next: Language) =>
          StaffRoute.Article.href({ params: { id }, search: next === original ? {} : { language: next } });

        const tab = ({ draft, language: one, state }: ArticleTranslation): ViewLink<never> => ({
          label: endonyms[one],
          lang: one,
          isCurrent: one === language,
          href: at(one),
          mark:
            draft !== null
              ? { icon: "edit", label: products.unpublishedChanges }
              : state === "outdated" || state === "incomplete"
                ? { icon: "schedule", label: names.state[state] }
                : undefined,
        });
        const tabs = [
          // The original comes first, as whoever changes something begins there.
          ...Array.map(
            Array.filter(written, ({ language: one }) => one === original),
            tab,
          ),
          ...Array.map(
            Array.filter(written, ({ language: one }) => one !== original),
            tab,
          ),
          ...Option.match(Array.head(missing), {
            onNone: () => [],
            onSome: (first): ReadonlyArray<ViewLink<never>> => [
              { label: own.translate, icon: "add", isCurrent: isNew, href: at(isNew ? language : first.language) },
            ],
          }),
        ];
        // What readers do not see yet is changed at once.
        const isRead = article.state === "published";
        const isWaiting = !isRead || Array.isReadonlyArrayNonEmpty(drafts);
        const sending = {
          success: isRead ? products.waits : undefined,
          // As long as something waits to be published, that is what the page is there for.
          look: isWaiting ? ("side" as const) : ("main" as const),
        };

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: h.span
                  .class("row")
                  .children(Published(h, texts, article.state), isLate && Status(h, "warn", own.outdated)),
                actions: [
                  readers === "everyone" &&
                    isRead &&
                    h.a
                      .class("button")
                      .attrs({ href: CustomerRoute.Article.href({ params: { id } }), rel: "external" })
                      .children(own.look),
                  ArticleMenu(h, {
                    props: {
                      subject: { id, language },
                      shown: isWaiting ? 1 : 0,
                      entries: [
                        isWaiting && {
                          name: "publish",
                          label: texts.content.networkIssues.publish,
                          icon: "check",
                          isMain: true,
                          success: products.published,
                        },
                        language !== original &&
                          !isNew && {
                            name: "removeText",
                            label: own.removeText,
                            icon: "delete",
                            isBad: true,
                            doubt: {
                              question: own.question(endonyms[language]),
                              consequence: texts.catalog.consequence,
                            },
                          },
                        {
                          name: "remove",
                          label: common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: texts.catalog.question(name), consequence: texts.catalog.consequence },
                        },
                      ],
                    },
                  }),
                ],
              }),
              Views(h, own.languages, tabs),
              isNew &&
                Within(
                  h,
                  own.translate,
                  Array.map(missing, ({ language: one }) => ({
                    label: endonyms[one],
                    lang: one,
                    isCurrent: one === language,
                    href: at(one),
                  })),
                ),
              Option.match(
                Option.flatMapNullishOr(shown, ({ draft, written: last }) => (draft === null ? null : last)),
                {
                  onNone: () => null,
                  onSome: ({ admin, changedAt }) =>
                    h.div.class("unpublished").children(
                      h.div.class("row").children(
                        Tag(h, null, products.unpublished),
                        admin !== null && h.span(admin),
                        h.span.class("faint").children(Moment(h, words, changedAt)),
                        UndoButton(h, {
                          key: language,
                          props: { subject: { id, language }, label: common.undo, look: "text" },
                        }),
                      ),
                    ),
                },
              ),
              language === original
                ? h.div
                    .key("original")
                    .class("stack stack-l")
                    .children(
                      OriginalText(h, h.reads, {
                        article,
                        language,
                        ...sending,
                        ready: readyIn(h.reads, {
                          pictures: newestOf(h.queries.pictures),
                          downloads: newestOf(h.queries.downloads),
                        }),
                      }),
                      Beside(
                        h,
                        [
                          h.div.class("card").children(
                            Facts(h, [
                              [own.views, format.number(views)],
                              [own.useful, votes === 0 ? null : own.ofVotes(...shareOf(words, useful, votes))],
                            ]),
                            Unfold(
                              h,
                              own.counts,
                              CountsForm(h, {
                                props: { subject: id, initial: { views, useful, useless } },
                                view: (form) => {
                                  const fields = Fields.of(h, words, form);
                                  return fields.form(
                                    fields.integer(fields.cell("views"), { label: own.views }),
                                    fields.integer(fields.cell("useful"), { label: own.useful }),
                                    fields.integer(fields.cell("useless"), { label: own.useless }),
                                    fields.save(),
                                  );
                                },
                              }),
                            ),
                          ),
                          h.div.class("card").children(PictureForm(h, { props: { isMain: false } })),
                        ],
                        Loaded(h, words, h.queries.categories, (categories) =>
                          ArticleSettingsPart(h, h.reads, article, categories),
                        ),
                      ),
                    )
                : h.div
                    .key(language)
                    .class("stack stack-l")
                    .children(
                      Option.isSome(shown) && TranslationFigures(h, h.reads, article, shown.value, original),
                      TranslationText(h, h.reads, { article, language, original, ...sending }),
                    ),
              Array.isReadonlyArrayNonEmpty(translations) &&
                Part(
                  h,
                  { title: own.languages },
                  Rows(h, words, {
                    rows: translations,
                    key: (one) => one.language,
                    current: language,
                    columns: [
                      {
                        name: common.language,
                        cell: ({ language: one }) => h.a.attrs({ href: at(one), lang: one }).children(endonyms[one]),
                      },
                      {
                        name: names.name,
                        cell: ({ state }) => Status(h, translationMoods[state], names.state[state]),
                      },
                      {
                        name: names.lastChanged,
                        cell: ({ written: last }) => last !== null && Moment(h, words, last.changedAt),
                      },
                      { name: names.changedBy, cell: ({ written: last }) => last?.admin ?? null },
                      {
                        name: own.paragraphs,
                        isNumber: true,
                        cell: ({ paragraphs: { all, current } }) =>
                          own.ofParagraphs(format.number(current), format.number(all)),
                      },
                    ],
                  }),
                ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetArticle.layer,
      ListCategories.layer,
      ListPictures.layer,
      ListDownloads.layer,
      WriteArticle.layer,
      SettleArticle.layer,
      PublishArticle.layer,
      UndoArticleText.layer,
      SetCounts.layer,
      RemoveArticle.layer,
      RemoveArticleText.layer,
    ]),
  );
