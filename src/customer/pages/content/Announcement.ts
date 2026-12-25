/** One piece of news. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { Lines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Beside, Head, Part } from "#components/Record";
import { Day, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { nameOfNetwork } from "#domain/Networks";
import { mailAddress, shareAddress } from "#domain/Sharing";

import * as About from "../../About.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetAnnouncement extends UiHttpApi.QueryService<GetAnnouncement>()("customer/GetAnnouncement", {
  ...queries,
  group: "content",
  endpoint: "announcement",
}) {}
class CountAnnouncementView extends UiHttpApi.CommandService<CountAnnouncementView>()(
  "customer/CountAnnouncementView",
  { ...commands, group: "content", endpoint: "countAnnouncementView", invalidates: () => [] },
) {}

const Message = UiSchema.TaggedEnum({ Counted: {} });

export const Announcement = Html.component({
  name: "Announcement",
  props: Schema.Struct({ route: CustomerRoute.subset(["Announcement"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    announcement: {
      query: GetAnnouncement,
      args: ({ props: { route }, reads: { words } }) => ({ params: route.params, query: { language: words.language } }),
    },
  },
})
  .make({
    // Whoever only asks for the address, such as a search engine, has not read it. A browser that shows it counts.
    init: ($) =>
      $.set(null).run(
        CountAnnouncementView.make({ params: $.props.route.params }).pipe(
          // Nobody reads news to be counted, so it does not matter to them whether that worked.
          Command.match({ onSuccess: () => Message.Counted(), onFailure: () => Message.Counted() }),
          Command.skipOnRestore,
        ),
      ),
    update: { Counted: ($) => $.model },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { news: own } = texts.content;
      const { shareOn, url } = visit.site;
      const here = new URL(CustomerRoute.Announcement.href({ params: h.props.route.params }), url).href;
      return LoadedPage(h, words, h.queries.announcement, ({ author, body, others, publishedAt, title }) => {
        const shared = { title: title.text, url: here };
        return Page(h, {
          props: {
            title: title.text,
            description: beginningOf(body.text),
            about: About.reading("NewsArticle", visit.site, { title, body, at: publishedAt }),
          },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1.attr("lang", foreign(words, title))),
                about: h.span.children(Moment(h, words, publishedAt), author !== null && ` · ${author}`),
                actions: [
                  Copyable(h, { props: { text: here, label: own.copyLink } }),
                  LinkButton(h, { href: mailAddress(shared), icon: "mail", label: own.mail }),
                ],
              }),
              Beside(
                h,
                [
                  Array.isReadonlyArrayNonEmpty(others) &&
                    Part(
                      h,
                      { title: own.others, more: h.a.attr("href", CustomerRoute.News.href()).children(own.all) },
                      Lines(
                        h,
                        own.others,
                        Array.map(others, (other) => ({
                          key: other.id,
                          name: other.title.text,
                          lang: foreign(words, other.title),
                          href: CustomerRoute.Announcement.href({ params: { id: other.id } }),
                          end: h.span
                            .class("faint small")
                            .children(Day(h, words, words.format.dayOf(other.publishedAt))),
                        })),
                      ),
                    ),
                ],
                h.section.class("stack").children(
                  h.div.class("reading").attr("lang", foreign(words, body)).children(Prose(h, body.text)),
                  Array.isReadonlyArrayNonEmpty(shareOn) &&
                    h.div.class("row").children(
                      h.span(own.share),
                      ...Array.map(shareOn, (network) =>
                        h.a
                          .key(network)
                          .attrs({
                            href: shareAddress(network, shared),
                            rel: "external nofollow noopener",
                            target: "_blank",
                          })
                          .children(nameOfNetwork(network)),
                      ),
                    ),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetAnnouncement.layer, CountAnnouncementView.layer]));
