/** Whether everything works, what does not, and what is planned. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign, Prose } from "#components/Prose";
import { Facts, Moment, Pager } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import type { NetworkIssueView } from "#domain/Content";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class WatchIssues extends UiHttpApi.QueryService<WatchIssues>()("customer/WatchIssues", {
  ...queries,
  group: "content",
  endpoint: "networkIssues",
  // Whoever waits for the end of an outage leaves the page open.
  refetchInterval: "1 minute",
}) {}

export const Status = Html.component({
  name: "Status",
  props: Schema.Struct({ route: CustomerRoute.subset(["Status"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    issues: {
      query: WatchIssues,
      args: ({ props: { route }, reads: { words } }) => ({ query: { ...route.search, language: words.language } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { vocabulary } = words.messages;
      const { status: own } = texts.content;
      const { before } = h.props.route.search;

      const entry = ({ body, endsAt, id, kind, startsAt, status, title }: typeof NetworkIssueView.Type) =>
        h.article
          .key(id)
          .class("card stack")
          .children(
            h.div
              .class("row-apart")
              .children(h.h3.attr("lang", foreign(words, title)).children(title.text), IssueBadge(h, words, status)),
            h.div.attr("lang", foreign(words, body)).children(Prose(h, body.text)),
            Facts(h, [
              [own.kind, vocabulary.issueKind[kind]],
              [own.begin, Moment(h, words, startsAt)],
              [own.end, endsAt === null ? null : Moment(h, words, endsAt)],
            ]),
          );

      return Page(h, {
        props: { title: texts.titles.Status },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.issues, (issues) => {
              const over = Array.filter(issues.entries, ({ status }) => status === "resolved");
              const current = Array.filter(issues.entries, ({ status }) => status !== "resolved");
              return h.div.class("stack-l stack").children(
                before === undefined &&
                  Array.isReadonlyArrayEmpty(current) &&
                  h.p.class("notice notice-good").children(own.calm),
                Array.isReadonlyArrayNonEmpty(current) &&
                  h.section.class("stack").children(h.h2(own.current), ...Array.map(current, entry)),
                Array.isReadonlyArrayNonEmpty(over) &&
                  h.section.class("stack").children(h.h2(own.past), ...Array.map(over, entry)),
                Pager(h, words, before, nextOf(issues), (search) => CustomerRoute.Status.href({ search })),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(WatchIssues.layer));
