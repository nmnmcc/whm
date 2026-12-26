/** Names that somebody else has, and that an account wants once they are free. A mail tells of that day. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { CustomerVisit } from "#domain/Site";
import { HostName } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { Visit } from "../../Visit.ts";

const group = "domains";

class ListWatched extends UiHttpApi.QueryService<ListWatched>()("customer/ListWatched", {
  ...queries,
  group,
  endpoint: "watched",
}) {}
class StartWatching extends UiHttpApi.CommandService<StartWatching>()("customer/StartWatching", {
  ...commands,
  group,
  endpoint: "watch",
}) {}
class StopWatching extends UiHttpApi.CommandService<StopWatching>()("customer/StopWatching", {
  ...commands,
  group,
  endpoint: "forget",
}) {}

const args = (name: HostName) => ({ params: { name } });
const StartButton = Action.make("StartWatchingButton", HostName, { command: StartWatching, args, needs: "orders" });
const StopButton = Action.make("StopWatchingButton", HostName, { command: StopWatching, args, needs: "orders" });

/** Whoever may not order anything has no use for the names either. */
const mayWatch = ({ session }: Pick<CustomerVisit, "session">): boolean =>
  session !== null && mayAccess(session, "orders");

const watched = {
  query: ListWatched,
  args: ({ reads: { visit } }: { readonly reads: { readonly visit: CustomerVisit } }) =>
    mayWatch(visit) ? {} : undefined,
};

/** Has one name watched, or leaves it alone again. */
export const WatchName = Html.component({
  name: "WatchName",
  props: Schema.Struct({ name: HostName }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit },
  queries: { watched },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit } = h.reads;
      const { watch } = texts.store.domain;
      const { name } = h.props;
      if (visit.session === null) {
        const next = CustomerRoute.Whois.href({ params: { name } });
        return LinkButton(h, {
          label: watch.start,
          icon: "bell",
          href: CustomerRoute.SignIn.href({ search: { next } }),
        });
      }
      return Option.match(AsyncResult.value(h.queries.watched), {
        onNone: () => h.span.class("as-is"),
        onSome: (names) =>
          Array.some(names, (one) => one.name === name)
            ? StopButton(h, { props: { subject: name, icon: "bell", label: watch.stop } })
            : StartButton(h, {
                props: {
                  subject: name,
                  icon: "bell",
                  label: watch.start,
                  success: watch.started,
                  isOff: hasUnconfirmedAddress(visit),
                },
              }),
      });
    },
  })
  .pipe(Component.provide([ListWatched.layer, StartWatching.layer, StopWatching.layer]));

/** All of them, for whoever has some. */
export const WatchedNames = Html.component({
  name: "WatchedNames",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { watched },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { name: label, watch } = texts.store.domain;
      return h.div.class("as-is").children(
        Option.match(Option.filter(AsyncResult.value(h.queries.watched), Array.isReadonlyArrayNonEmpty), {
          onNone: () => null,
          onSome: (names) =>
            Part(
              h,
              { title: watch.title },
              Rows(h, words, {
                rows: names,
                key: ({ name }) => name,
                columns: [
                  {
                    name: label,
                    cell: ({ name }) =>
                      h.a.attr("href", CustomerRoute.Whois.href({ params: { name } })).children(format.host(name)),
                  },
                  { name: watch.since, cell: ({ since }) => Moment(h, words, since) },
                  {
                    name: null,
                    cell: ({ name }) => StopButton(h, { props: { subject: name, label: watch.end, look: "text" } }),
                  },
                ],
              }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([ListWatched.layer, StopWatching.layer]));
