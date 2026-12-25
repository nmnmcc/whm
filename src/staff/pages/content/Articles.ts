/** The articles of the help and the sections in which they stand, for those who write them. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { LinkIconButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Day, Moment, Pager } from "#components/Show";
import { Sorting } from "#components/Sorting";
import { nextOf, Rows, Table } from "#components/Table";
import { told } from "#components/Toasts";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { CategoryRecord, StaffArticleEntry } from "#domain/Content";
import type { CategoryId } from "#domain/Ids";
import { endonyms, Language, monograms } from "#domain/Language";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { articleStates, Published, readersIn } from "./ArticleFields.ts";
import { CategoryForms } from "./CategoryForms.ts";
import { arrangedAs, ListCategories, placesOf, shareOf } from "./Sections.ts";

class ListArticles extends UiHttpApi.QueryService<ListArticles>()("staff/ListArticles", {
  ...queries,
  group: "staffContent",
  endpoint: "articles",
}) {}
class GetArticleFigures extends UiHttpApi.QueryService<GetArticleFigures>()("staff/GetArticleFigures", {
  ...queries,
  group: "staffContent",
  endpoint: "articleFigures",
}) {}
class ListMissedSearches extends UiHttpApi.QueryService<ListMissedSearches>()("staff/ListMissedSearches", {
  ...queries,
  group: "staffContent",
  endpoint: "missedSearches",
}) {}
class ArrangeCategories extends UiHttpApi.CommandService<ArrangeCategories>()("staff/ArrangeCategories", {
  ...commands,
  group: "staffContent",
  endpoint: "arrangeCategories",
}) {}

const Message = UiSchema.TaggedEnum({
  Moved: { from: Schema.Int, to: Schema.Int },
  Arranged: {},
  Failed: { failure: Failure },
});

type Standing = "has" | "outdated" | "missing";

/** A language as a small box, which looks as its text stands. */
const LanguageBox = <M>(h: Html.H<M>, language: Language, standing: Standing) =>
  h.span.class("language-box", `language-box-${standing}`).children(monograms[language]);

const standingNames = ({ catalog: { translations } }: StaffTexts): Readonly<Record<Standing, string>> => ({
  has: translations.state.current,
  outdated: translations.state.outdated,
  missing: translations.state.missing,
});

/** In which languages an article is, and where the original says something else by now. */
const LanguageBoxes = <M>(h: Html.H<M>, texts: StaffTexts, { languages }: Pick<StaffArticleEntry, "languages">) => {
  const names = standingNames(texts);
  return h.ul.class("language-boxes").children(
    ...Array.map(Language.literals, (language) => {
      const standing = pipe(
        Array.findFirst(languages, (one) => one.language === language),
        Option.match({
          onNone: () => "missing" as const,
          onSome: ({ isOutdated }) => (isOutdated ? "outdated" : "has"),
        }),
      );
      const said = `${endonyms[language]}: ${names[standing]}`;
      return h.li
        .key(language)
        .attr("title", said)
        .children(
          LanguageBox(h, language, standing).attr("aria-hidden", "true"),
          h.span.class("unseen").children(said),
        );
    }),
  );
};

const countOf = ({ articles: { customers, everyone, nobody } }: CategoryRecord) => customers + everyone + nobody;

export const Articles = Html.component({
  name: "Articles",
  props: Schema.Struct({ route: StaffRoute.subset(["Articles"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    articles: {
      query: ListArticles,
      args: ({ props }) => ({ query: Struct.omit(props.route.search, ["edit", "remove"]) }),
    },
    figures: { query: GetArticleFigures, args: () => ({}) },
    categories: { query: ListCategories, args: () => ({}) },
    missed: { query: ListMissedSearches, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($, message) =>
      Message.match(message, {
        Moved: ({ from, to }) =>
          pipe(
            AsyncResult.value($.queries.categories),
            Option.flatMap((categories) => arrangedAs(placesOf($.reads.words, categories), from, to)),
            Option.match({
              onNone: () => $.model,
              onSome: (payload) =>
                $.run(
                  ArrangeCategories.make({ payload }).pipe(
                    Command.match({
                      onSuccess: () => Message.Arranged(),
                      onFailure: (failure) => Message.Failed({ failure }),
                    }),
                  ),
                ),
            }),
          ),
        Arranged: () => $.model,
        Failed: ({ failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
      }),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { articles: own, categories: sections, announcements } = texts.content;
      const { route } = h.props;
      const { before, edit: _, remove: __, ...search } = route.search;
      const at = (next: typeof route.search) => StaffRoute.Articles.href({ search: next });
      const figures = Option.getOrUndefined(AsyncResult.value(h.queries.figures));
      const states = articleStates(texts);
      const missed = Option.getOrElse(AsyncResult.value(h.queries.missed), Array.empty);
      const add = { label: texts.titles.NewArticle, href: StaffRoute.NewArticle.href() };

      const Rubrics = (categories: ReadonlyArray<CategoryRecord>) => {
        const places = placesOf(words, categories);
        const line = (place: { readonly name: string; readonly id: CategoryId | undefined; readonly count: number }) =>
          h.a
            .class("rubric")
            .attrs({
              href: at(
                place.id === undefined ? Struct.omit(search, ["categoryId"]) : { ...search, categoryId: place.id },
              ),
              "aria-current": search.categoryId === place.id ? "true" : undefined,
            })
            .children(h.span(place.name), h.span.class("number").children(format.number(place.count)));
        const row = (index: number) => {
          const place = places[index];
          if (place === undefined) return null;
          const { category, depth } = place;
          const name = words.translate(category.name);
          return h.div.class("rubric-row", depth > 0 && "rubric-within").children(
            line({ name, id: category.id, count: countOf(category) }),
            visit.may("content.change") &&
              LinkIconButton(h, {
                icon: "edit",
                label: common.about(sections.edit, name),
                isBare: true,
                href: at({ ...search, edit: category.id }),
              }),
          );
        };
        return h.section.class("stack").children(
          h.h2(sections.all),
          h.div.children(
            line({ name: common.all, id: undefined, count: figures?.all ?? 0 }),
            visit.may("content.change")
              ? Sorting(h, words, {
                  rows: Array.map(places, ({ category: { id, name } }) => ({ id, name: words.translate(name) })),
                  moved: (from, to) => Message.Moved({ from, to }),
                  row,
                })
              : h.ul.children(...Array.map(places, ({ category: { id } }, index) => h.li.key(id).children(row(index)))),
          ),
        );
      };

      const List = (categories: ReadonlyArray<CategoryRecord>) => {
        const paths = placesOf(words, categories);
        const names = standingNames(texts);
        return Loaded(h, words, h.queries.articles, (articles) =>
          h.div.class("stack").children(
            Table(h, words, {
              rows: articles.entries,
              key: ({ id }) => id,
              empty: { add },
              columns: [
                {
                  name: announcements.title,
                  cell: ({ categoryId, id, title, updatedAt }) =>
                    h.div.children(
                      h.a.attr("href", StaffRoute.Article.href({ params: { id } })).children(words.translate(title)),
                      h.div.class("faint small").children(
                        ...pipe(
                          Array.findFirst(paths, ({ category }) => category.id === categoryId),
                          Option.match({ onNone: () => [], onSome: ({ path }) => [path, " · "] }),
                        ),
                        Day(h, words, format.dayOf(updatedAt)),
                      ),
                    ),
                },
                { name: announcements.state, isBeside: true, cell: ({ state }) => Published(h, texts, state) },
                {
                  name: own.readers,
                  cell: ({ readers }) => h.span.class("whole-words").children(vocabulary.readers[readers]),
                },
                { name: own.languages, cell: (article) => LanguageBoxes(h, texts, article) },
                { name: own.views, isNumber: true, cell: ({ views }) => format.number(views) },
                {
                  name: own.useful,
                  isNumber: true,
                  cell: ({ useful, useless }) => useful + useless > 0 && shareOf(words, useful, useful + useless)[2],
                },
              ],
            }),
            Array.isReadonlyArrayNonEmpty(articles.entries) &&
              h.ul
                .class("language-key")
                .attr("aria-hidden", "true")
                .children(
                  ...Array.map(["has", "outdated", "missing"] as const, (standing) =>
                    h.li.key(standing).children(LanguageBox(h, words.house, standing), names[standing]),
                  ),
                ),
            Pager(h, words, before, nextOf(articles), (more) => at({ ...search, ...more })),
          ),
        );
      };

      return Page(h, {
        props: { title: texts.titles.Articles },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, { props: { ...add, look: "main", icon: "add" } }),
                Opening(h, {
                  key: "category",
                  props: { label: sections.add, href: at({ ...search, edit: "new" }), look: "side", icon: "add" },
                }),
              ],
            }),
            Views(
              h,
              announcements.state,
              stateViews(words, {
                names: states,
                counts: figures?.states ?? {},
                all: figures?.all,
                now: search.state,
                href: (state) => at(state === undefined ? {} : { state }),
              }),
            ),
            Filter(
              h,
              FilterText({ label: common.search, name: "search", value: search.search }),
              FilterChoice({
                label: own.readers,
                name: "readers",
                value: search.readers,
                options: readersIn(words),
              }),
              FilterChoice({
                label: common.language,
                name: "language",
                value: search.language,
                options: Array.map(Language.literals, (value) => ({ value, label: endonyms[value] })),
              }),
              FilterChoice({
                label: own.writer,
                name: "writer",
                value: search.writer,
                options: Array.map(figures?.writers ?? [], ({ id, name }) => ({ value: id, label: name })),
              }),
            ),
            Loaded(h, words, h.queries.categories, (categories) =>
              h.div
                .class("stack")
                .children(
                  CategoryForms(h, { props: { route, categories } }),
                  h.div.class("rubrics").children(Rubrics(categories), List(categories)),
                ),
            ),
            Array.isReadonlyArrayNonEmpty(missed) &&
              Part(
                h,
                { title: own.missed.title },
                Rows(h, words, {
                  rows: missed,
                  key: (each) => `${each.language} ${each.search}`,
                  columns: [
                    {
                      name: own.missed.search,
                      cell: (each) => h.span.attr("lang", each.language).children(each.search),
                    },
                    { name: own.missed.language, cell: ({ language }) => endonyms[language] },
                    { name: own.missed.times, isNumber: true, cell: ({ times }) => format.number(times) },
                    { name: own.missed.lastAt, cell: ({ lastAt }) => Moment(h, words, lastAt) },
                  ],
                }),
              ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListArticles.layer,
      GetArticleFigures.layer,
      ListCategories.layer,
      ListMissedSearches.layer,
      ArrangeCategories.layer,
    ]),
  );
