/** An article of the help, with the question whether it helped. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { anchorOf, Article as Reading, beginningOf, foreign } from "#components/Prose";
import { Beside, Head, Part } from "#components/Record";
import { Words } from "#components/Words";
import { chaptersOf, read } from "#domain/Markdown";

import * as About from "../../About.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailSettings } from "./MailSettings.ts";
import { ArticleLink, Changed, FileLink, SectionPath, sizeOf } from "./Sections.ts";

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
      const { help: own } = texts.content;
      const { useful, useless } = texts.support.ticket;
      const isAnswered = wasUseful !== null;
      const answer = (isUseful: boolean, label: string, votes: number) =>
        h.button
          .class("button")
          .attrs({
            type: "button",
            "aria-pressed": `${wasUseful === isUseful}`,
            "aria-disabled": isAnswered ? "true" : undefined,
          })
          .on("click", () => (isAnswered ? undefined : Message.Answered({ wasUseful: isUseful })))
          .children(
            wasUseful === isUseful && Icon(h, "check"),
            label,
            h.span(words.format.number(votes + (wasUseful === isUseful ? 1 : 0))),
          );

      return LoadedPage(
        h,
        words,
        h.queries.article,
        ({ body, files, path, related, searchTexts, tags, title, updatedAt, votes }) => {
          const document = read(body.text);
          const chapters = Array.fromIterable(chaptersOf(document).values());
          return Page(h, {
            props: {
              title: title.text,
              headTitle: searchTexts.title ?? title.text,
              description: searchTexts.description ?? beginningOf(body.text),
              about: About.reading("Article", visit.site, { title, body, at: updatedAt }),
            },
            view: (page) =>
              h.article.class("stack stack-l").children(
                SectionPath(h, h.reads, h.props.route, path),
                Head(h, {
                  title: page.title(h.h1.attr("lang", foreign(words, title))),
                  about: h.span.children(own.changed, " ", Changed(h, words, updatedAt)),
                }),
                Beside(
                  h,
                  [
                    chapters.length > 1 &&
                      h.div.class("only-wide").children(
                        Part(
                          h,
                          { title: own.contents },
                          h.ol
                            .class("lines contents")
                            .attr("lang", foreign(words, body))
                            .children(
                              ...Array.map(chapters, (chapter) =>
                                h.li
                                  .key(chapter.id)
                                  .children(h.a.attr("href", `#${anchorOf(chapter)}`).children(chapter.text)),
                              ),
                            ),
                        ),
                      ),
                    Array.isReadonlyArrayNonEmpty(related) &&
                      Part(
                        h,
                        { title: own.related },
                        h.ul
                          .class("lines")
                          .children(
                            ...Array.map(related, (each) => h.li.key(each.id).children(ArticleLink(h, words, each))),
                          ),
                      ),
                    Array.isReadonlyArrayNonEmpty(files) &&
                      Part(
                        h,
                        { title: own.kind.files },
                        h.ul
                          .class("lines")
                          .children(
                            ...Array.map(files, (file) =>
                              h.li
                                .key(file.id)
                                .children(
                                  h.div.class("lines-text").children(FileLink(h, h.reads, file)),
                                  h.span.class("lines-end faint small").children(sizeOf(h.reads, file)),
                                ),
                            ),
                          ),
                      ),
                    Array.isReadonlyArrayNonEmpty(tags) &&
                      Part(
                        h,
                        { title: own.tags },
                        h.ul
                          .class("row")
                          .children(
                            ...Array.map(tags, (tag) =>
                              h.li
                                .key(tag)
                                .children(
                                  h.a.attr("href", CustomerRoute.Help.href({ search: { search: tag } })).children(tag),
                                ),
                            ),
                          ),
                      ),
                  ],
                  h.section.class("stack").children(
                    h.div
                      .class("reading")
                      .attr("lang", foreign(words, body))
                      .children(Reading(h, document, (inner, key) => MailSettings(inner, { key }))),
                    h.div
                      .class("row")
                      .attrs({ role: "group", "aria-label": texts.support.tickets.rating })
                      .children(answer(true, useful, votes.useful), answer(false, useless, votes.useless)),
                  ),
                ),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([ReadArticle.layer, CountView.layer, Vote.layer]));
