/** What is wrong with the network, or soon will be, above every page. Whoever has read a notice can close it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { tell } from "#components/Cookie";
import { Icon, type IconName } from "#components/Icon";
import { Words } from "#components/Words";
import { NetworkIssueId } from "#domain/Ids";
import type { IssueKind } from "#domain/Vocabulary";

import { queries } from "./Client.ts";
import { IssueLink } from "./pages/content/Issues.ts";
import { Texts } from "./Texts.ts";

class WatchNotices extends UiHttpApi.QueryService<WatchNotices>()("customer/WatchNotices", {
  ...queries,
  group: "content",
  endpoint: "issueNotices",
  refetchInterval: "5 minutes",
}) {}

/** The page itself shows that a notice is closed. A browser that keeps nothing shows it again on the next visit. */
const KeepClosed = Command.make("KeepClosed", { args: { closed: Schema.Array(NetworkIssueId) } }, ({ closed }) =>
  tell("closedIssues", Array.join(closed, " ")),
);

const Message = UiSchema.TaggedEnum({ Closed: { id: NetworkIssueId, current: Schema.Array(NetworkIssueId) } });

/** So many leave room for the page. Whoever closes one sees the next. */
const most = 3;

const icons: Readonly<Record<IssueKind, IconName>> = { outage: "warning", maintenance: "schedule", other: "info" };

export const CurrentIssues = Html.component({
  name: "CurrentIssues",
  props: Schema.Struct({
    /** Those that were closed before the page was opened. */
    closed: Schema.Array(NetworkIssueId),
    /** The one that the page itself is about. */
    shown: Schema.NullOr(NetworkIssueId),
  }),
  model: Schema.Struct({ closed: Schema.Array(NetworkIssueId) }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    notices: { query: WatchNotices, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
  },
})
  .make({
    init: ($) => ({ closed: $.props.closed }),
    update: {
      Closed: ($, { current, id }) => {
        // What is over is forgotten, so that the browser does not keep more and more.
        const closed = [...Array.intersection($.model.closed, current), id];
        return $.set({ closed }).run(KeepClosed.make({ closed }).pipe(Command.asNoop));
      },
    },
    view: (h, { closed }) => {
      const { texts, words } = h.reads;
      const { issues: own } = texts.frame;
      const notices = Option.getOrElse(AsyncResult.value(h.queries.notices), Array.empty);
      const current = Array.map(notices, ({ id }) => id);

      return h.ul
        .class("notices")
        .attrs({ "aria-label": texts.titles.Status, "aria-live": "polite" })
        .children(
          ...Array.map(
            Array.take(
              Array.filter(notices, ({ id }) => id !== h.props.shown && !Array.contains(closed, id)),
              most,
            ),
            ({ id, kind, phase, services, startsAt, title }) => {
              const at = words.format.instant(startsAt);
              return h.li
                .key(id)
                .class("notice", phase === "current" && "notice-warn")
                .children(
                  Icon(h, icons[kind]),
                  h.div(
                    IssueLink(h, words, { id, title }),
                    h.div.class("small").children(phase === "current" ? own.since(at) : own.planned(at)),
                    Array.isReadonlyArrayNonEmpty(services) && h.div.class("small").children(texts.content.status.own),
                  ),
                  IconButton(h, {
                    icon: "close",
                    label: own.close(title.text),
                    onPress: Message.Closed({ id, current }),
                  }),
                );
            },
          ),
        );
    },
  })
  .pipe(Component.provide(WatchNotices.layer));
