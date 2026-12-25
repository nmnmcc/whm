/**
 * A key that was just made. It is shown only this once, with a call that tries
 * it, and tells when that call has come. Whoever leaves before they have it is
 * asked first.
 */
import { Array, Option, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { Part } from "#components/Record";
import { Facts, Moment, Status } from "#components/Show";
import { Unsaved } from "#components/Unsaved";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";
import { ApiKeySecret } from "#domain/Staff";

import { addresses, outside } from "../../Client.ts";
import { UseStatus } from "../../Keys.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { group } from "./Keys.ts";

/** Somebody tries the key in another window, and looks here for what comes of it. */
class WatchKeys extends UiHttpApi.QueryService<WatchKeys>()("staff/WatchKeys", {
  ...outside,
  group,
  endpoint: "keys",
  refetchInterval: "3 seconds",
}) {}

const Message = UiSchema.TaggedEnum({ Pressed: {} });
const Events = UiSchema.TaggedEnum({ Kept: {} });

export const FreshKey = Html.component({
  name: "FreshKey",
  props: Schema.Struct({
    secret: ApiKeySecret,
    /** Whether it is in front of a page, which nobody leaves by accident. */
    isInFront: Schema.Boolean,
  }),
  model: Schema.Struct({ isKept: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: {
    words: Words,
    texts: Texts,
    visit: Visit,
    unsaved: {
      provider: Unsaved,
      optional: true,
      report: ({ isKept }, { isInFront }) => (isKept ? "nothing" : isInFront ? "front" : "page"),
    },
  },
  queries: { keys: { query: WatchKeys, args: () => ({}) } },
})
  .make({
    init: () => ({ isKept: false }),
    update: { Pressed: ($) => $.set({ isKept: true }).emit(Events.Kept()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { keys: own } = texts.profile;
      const { id, key: secret } = h.props.secret;
      const key = Redacted.value(secret);
      const self = addressIn(visit.site, addresses.staffSelf.get());
      const use = Option.getOrNull(
        Option.flatMap(AsyncResult.value(h.queries.keys), (keys) =>
          Option.flatMap(
            Array.findFirst(keys, (one) => one.id === id),
            ({ lastUse }) => Option.fromNullOr(lastUse),
          ),
        ),
      );
      return h.div.class("stack stack-l").children(
        Part(
          h,
          { title: own.fresh, more: h.span.class("faint small").children(own.freshHint) },
          h.p(h.code(Copyable(h, { key: "key", props: { text: key } }))),
        ),
        Part(
          h,
          { title: own.trial },
          h.p(
            h.code(
              Copyable(h, { key: "call", props: { text: `curl --header "Authorization: Bearer ${key}" ${self}` } }),
            ),
          ),
        ),
        Part(
          h,
          { title: use === null ? own.firstCall : own.lastCall },
          h.div.attr("role", "status").children(
            use === null
              ? Status(h, "quiet", own.waiting)
              : Facts(h, [
                  [own.time, Moment(h, words, use.at)],
                  [own.from, h.code(use.from)],
                  [own.result, UseStatus(h, use.status)],
                ]),
          ),
        ),
        h.div(Button(h, { label: own.kept, look: "main", onPress: Message.Pressed() })),
      );
    },
  })
  .pipe(Component.provide(WatchKeys.layer));
