/** The latest that happened to a record, for a part of its page. Whoever may read the logs finds the rest there. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Log } from "#components/Log";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { TimelineEntry } from "#domain/Logs";
import { RecordId, RelatedKind } from "#domain/Matter";
import { activityText } from "#localization/ActivityText";

import { queries } from "./Client.ts";
import { workName } from "./pages/logs/TroubleText.ts";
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
      const byItself = vocabulary.actorKind.system;
      const told = TimelineEntry.match({
        Activity: ({ activity, actor, name }) => ({
          who: name ?? vocabulary.actorKind[actor],
          what: activityText(words, activity),
        }),
        Mail: ({ subject }) => ({ who: byItself, what: subject }),
        Failure: (failure) => ({ who: byItself, what: workName({ texts, words }, failure) }),
        Call: ({ action }) => ({ who: byItself, what: action }),
      });
      return Part(
        h,
        {
          title: texts.titles.Activities,
          more:
            visit.sees("Activities") &&
            h.a.attr("href", StaffRoute.Activities.href({ search: { about: h.props.id } })).children(common.all),
        },
        Loaded(h, words, h.queries.history, ({ entries }) =>
          Array.isReadonlyArrayNonEmpty(entries)
            ? Log(
                h,
                Array.map(Array.take(entries, most), (entry) => {
                  const { what, who } = told(entry);
                  return {
                    key: entry.id,
                    when: words.format.instant(entry.createdAt),
                    who,
                    what: h.span
                      .class("row")
                      .children(entry._tag === "Failure" && Status(h, "bad", vocabulary.queueKind.Failure), what),
                  };
                }),
              )
            : h.p.class("faint").children(common.nothing),
        ),
      );
    },
  })
  .pipe(Component.provide(GetHistory.layer));
