/** An article of the help, with the question whether it helped. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";

import * as About from "../../About.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Path } from "./Sections.ts";

class ReadArticle extends UiHttpApi.QueryService<ReadArticle>()("customer/ReadArticle", {
  ...queries,
  group: "content",
  endpoint: "article",
}) {}
/** Nothing on the page shows the numbers, so nothing has to be asked for again. */
const counting = { ...commands, group: "content", invalidates: () => [] } as const;
class CountView extends UiHttpApi.CommandService<CountView>()("customer/CountView", {
  ...counting,
  endpoint: "countView",
}) {}
class CountUseful extends UiHttpApi.CommandService<CountUseful>()("customer/CountUseful", {
  ...counting,
  endpoint: "countUseful",
}) {}

const Message = UiSchema.TaggedEnum({ Answered: { wasUseful: Schema.Boolean }, Counted: {} });

/** Nobody reads an article to be counted, so it does not matter to them whether that worked. */
const quietly = Command.match({ onSuccess: () => Message.Counted(), onFailure: () => Message.Counted() });

export const Article = Html.component({
  name: "Article",
  props: Schema.Struct({ route: CustomerRoute.subset(["Article"]) }),
  model: Schema.Struct({ wasUseful: Schema.NullOr(Schema.Boolean) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    article: {
      query: ReadArticle,
      args: ({ props: { route }, reads: { words } }) => ({ params: route.params, query: { language: words.language } }),
    },
  },
})
  .make({
    // Whoever only asks for the address, such as a search engine, has not read it. A browser that shows it counts.
    init: ($) =>
      $.set({ wasUseful: null }).run(
        CountView.make({ params: $.props.route.params }).pipe(quietly, Command.skipOnRestore),
      ),
    update: {
      Answered: ($, { wasUseful }) => {
        const answered = $.set({ wasUseful });
        return wasUseful ? answered.run(CountUseful.make({ params: $.props.route.params }).pipe(quietly)) : answered;
      },
      Counted: ($) => $.model,
    },
    view: (h, { wasUseful }) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { help: own } = texts.content;
      const answer = (isUseful: boolean, label: string) =>
        h.button
          .class("button")
          .attr("type", "button")
          .on("click", Message.Answered({ wasUseful: isUseful }))
          .children(label);

      return LoadedPage(h, words, h.queries.article, ({ body, path, searchTexts, title, updatedAt }) =>
        Page(h, {
          props: {
            title: title.text,
            headTitle: searchTexts.title ?? title.text,
            description: searchTexts.description ?? beginningOf(body.text),
            about: About.reading("Article", visit.site, { title, body, at: updatedAt }),
          },
          view: (page) =>
            h.article.class("stack").children(
              Path(h, words, texts, path),
              page.title(h.h1.attr("lang", foreign(words, title))),
              h.div.attr("lang", foreign(words, body)).children(Prose(h, body.text)),
              h.p.class("faint small").children(own.changed, " ", Moment(h, words, updatedAt)),
              h.section
                .class("card stack narrow")
                .attr("aria-live", "polite")
                .children(
                  wasUseful === null
                    ? h.div.class("row").children(h.h2(own.useful), answer(true, common.yes), answer(false, common.no))
                    : wasUseful
                      ? h.p(own.thanks)
                      : h.p
                          .class("row")
                          .children(
                            own.sorry,
                            h.a.attr("href", CustomerRoute.NewTicket.href()).children(texts.titles.NewTicket),
                          ),
                ),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([ReadArticle.layer, CountView.layer, CountUseful.layer]));
