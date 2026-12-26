/** The latest that happened to a record, for a part of its page. Whoever may read the logs finds the rest there. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Log } from "#components/Log";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { RecordId, RelatedKind } from "#domain/Matter";

import { queries } from "./Client.ts";
import { actorOf, entryName } from "./pages/logs/LogParts.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

class GetHistory extends UiHttpApi.QueryService<GetHistory>()("staff/GetHistory", {
  ...queries,
  group: "overview",
  endpoint: "history",
}) {}

/** So many entries are enough to know what was done last. */
const most = 5;

export const History = Html.component({
  name: "History",
  props: Schema.Struct({ kind: RelatedKind, id: RecordId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    history: { query: GetHistory, args: ({ props }) => ({ params: props, query: { only: "deeds" as const } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const what = entryName(h.reads);
      return Part(
        h,
        {
          title: texts.logs.views.Activity,
          more:
            visit.sees("Log") &&
            h.a.attr("href", StaffRoute.Log.href({ search: { about: h.props.id } })).children(common.all),
        },
        Loaded(h, words, h.queries.history, ({ entries }) =>
          Array.isReadonlyArrayNonEmpty(entries)
            ? Log(
                h,
                Array.map(Array.take(entries, most), (entry) => ({
                  key: entry.id,
                  when: words.format.instant(entry.createdAt),
                  // Of a mail it is of more use to know who has it. One that went to several people is there for each.
                  who: entry._tag === "Mail" ? entry.recipient : actorOf(h.reads, entry),
                  what: h.span
                    .class("row")
                    .children(entry._tag === "Failure" && Status(h, "bad", vocabulary.queueKind.Failure), what(entry)),
                })),
              )
            : h.p.class("faint").children(common.nothing),
        ),
      );
    },
  })
  .pipe(Component.provide(GetHistory.layer));
