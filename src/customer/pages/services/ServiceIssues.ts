/** What is wrong with the server of a service, or soon will be. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Moment } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { IssueLink } from "../content/Issues.ts";

export class ListServiceIssues extends UiHttpApi.QueryService<ListServiceIssues>()("customer/ListServiceIssues", {
  ...queries,
  group: "services",
  endpoint: "issues",
}) {}

export const ServiceIssues = Html.component({
  name: "ServiceIssues",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    issues: { query: ListServiceIssues, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const issues = Array.filter(Option.getOrElse(AsyncResult.value(h.queries.issues), Array.empty), ({ services }) =>
        Array.some(services, ({ id }) => id === h.props.id),
      );
      return h.div.children(
        Array.isReadonlyArrayNonEmpty(issues) &&
          Part(
            h,
            { title: texts.content.status.trouble },
            h.ul
              .class("lines")
              .children(
                ...Array.map(issues, (issue) =>
                  h.li
                    .key(issue.id)
                    .children(
                      h.div
                        .class("lines-text")
                        .children(
                          IssueLink(h, words, issue),
                          h.span.class("lines-about").children(Moment(h, words, issue.startsAt)),
                        ),
                      h.div.class("lines-end").children(IssueBadge(h, words, issue.status)),
                    ),
                ),
              ),
          ),
      );
    },
  })
  .pipe(Component.provide(ListServiceIssues.layer));
