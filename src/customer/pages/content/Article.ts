/** An article of the help, with the question whether it helped. */
import { Button } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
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
import { ArticleEntries, Path, TagLink } from "./Sections.ts";

class ReadArticle extends UiHttpApi.QueryService<ReadArticle>()("customer/ReadArticle", {
  ...queries,
  group: "content",
  endpoint: "article",
}) {}
/** The numbers on the page are those from before the reader came, so that nothing has to be asked for again. */
const counting = { ...commands, group: "content", invalidates: () => [] } as const;
class CountView extends UiHttpApi.CommandService<CountView>()("customer/CountView", {
  ...counting,
  endpoint: "countView",
}) {}
class Vote extends UiHttpApi.CommandService<Vote>()("customer/Vote", { ...counting, endpoint: "vote" }) {}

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
      Answered: ($, { wasUseful }) =>
        $.set({ wasUseful }).run(
          Vote.make({ params: $.props.route.params, payload: { isUseful: wasUseful } }).pipe(quietly),
        ),
      Counted: ($) => $.model,
    },
    view: (h, { wasUseful }) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { help: own } = texts.content;
      const answer = (isUseful: boolean, label: string) =>
        Button(h, { label, color: "outlined", onPress: Message.Answered({ wasUseful: isUseful }) });

      return LoadedPage(
        h,
        words,
        h.queries.article,
        ({ body, path, related, searchTexts, tags, title, updatedAt, votes }) =>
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
                Array.isReadonlyArrayNonEmpty(tags) &&
                  h.ul
                    .class("row choices")
                    .attr("aria-label", own.tags)
                    .children(...Array.map(tags, (tag) => h.li.key(tag).children(TagLink(h, tag)))),
                h.p.class("faint small").children(own.changed, " ", Moment(h, words, updatedAt)),
                h.section
                  .class("card stack narrow")
                  .attr("aria-live", "polite")
                  .children(
                    wasUseful === null
                      ? h.div
                          .class("row")
                          .children(h.h2(own.useful), answer(true, common.yes), answer(false, common.no))
                      : wasUseful
                        ? h.p(own.thanks)
                        : h.p
                            .class("row")
                            .children(
                              own.sorry,
                              h.a.attr("href", CustomerRoute.NewTicket.href()).children(texts.titles.NewTicket),
                            ),
                    votes.useful > 0 &&
                      h.p
                        .class("faint small")
                        .children(own.votes(words.format.number(votes.useful), words.format.number(votes.all))),
                  ),
                Array.isReadonlyArrayNonEmpty(related) &&
                  h.section
                    .class("stack")
                    .children(h.h2(own.related), h.ul.class("tree").children(...ArticleEntries(h, words, related))),
              ),
          }),
      );
    },
  })
  .pipe(Component.provide([ReadArticle.layer, CountView.layer, Vote.layer]));
