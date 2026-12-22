/** What is wrong with the server of a service, or soon will be. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { IssueEntry } from "../content/IssueEntry.ts";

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
      const issues = Array.filter(Option.getOrElse(AsyncResult.value(h.queries.issues), Array.empty), ({ services }) =>
        Array.contains(services, h.props.id),
      );
      return h.div.children(
        Array.isReadonlyArrayNonEmpty(issues) &&
          h.section
            .class("stack")
            .children(
              h.h2(h.reads.texts.content.status.trouble),
              ...Array.map(issues, (issue) => IssueEntry(h, h.reads, issue)),
            ),
      );
    },
  })
  .pipe(Component.provide(ListServiceIssues.layer));
