/** What is wrong with the network, or soon will be, above every page. Whoever has read a notice can close it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { tell } from "#components/Cookie";
import { Icon, type IconName } from "#components/Icon";
import { foreign } from "#components/Prose";
import { Words } from "#components/Words";
import type { IssueNotice } from "#domain/Content";
import { NetworkIssueId } from "#domain/Ids";
import { type IssueKind, mayRead } from "#domain/Vocabulary";

import { queries } from "./Client.ts";
import { CustomerRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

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
  /** Those that were closed before the page was opened. */
  props: Schema.Struct({ closed: Schema.Array(NetworkIssueId) }),
  model: Schema.Struct({ closed: Schema.Array(NetworkIssueId) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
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
      const { texts, visit, words } = h.reads;
      const { issues: own } = texts.frame;
      const notices = Option.getOrElse(AsyncResult.value(h.queries.notices), Array.empty);
      const current = Array.map(notices, ({ id }) => id);

      /** More about it is on the page of the network or, for whoever does not see that, on the page of a service. */
      const pageOf = ({ id, services }: IssueNotice) =>
        mayRead(visit.site.networkReaders, visit.session !== null)
          ? `${CustomerRoute.Status.href()}#${id}`
          : Option.match(Array.head(services), {
              onNone: () => CustomerRoute.Services.href(),
              onSome: (service) => CustomerRoute.Service.href({ params: { id: service } }),
            });

      return h.ul
        .class("notices")
        .attrs({ "aria-label": texts.titles.Status, "aria-live": "polite" })
        .children(
          ...Array.map(
            Array.take(
              Array.filter(notices, ({ id }) => !Array.contains(closed, id)),
              most,
            ),
            (notice) => {
              const { id, kind, phase, services, startsAt, title } = notice;
              const at = words.format.instant(startsAt);
              return h.li
                .key(id)
                .class("notice", phase === "current" && "notice-warn")
                .children(
                  Icon(h, icons[kind]),
                  h.div(
                    h.a.attrs({ href: pageOf(notice), lang: foreign(words, title) }).children(title.text),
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
