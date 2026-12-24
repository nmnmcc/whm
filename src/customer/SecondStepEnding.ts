/**
 * Tells whoever is signed in that staff take their second step away, on every
 * page. If they have not asked for that, somebody else has, and may read their
 * mail as well.
 */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Icon } from "#components/Icon";
import { Words } from "#components/Words";

import { commands } from "./Client.ts";

class KeepOwn extends UiHttpApi.CommandService<KeepOwn>()("customer/KeepSecondStep", {
  ...commands,
  group: "self",
  endpoint: "keepSecondStep",
}) {}
const KeepButton = Action.make("KeepSecondStepButton", Schema.Null, { command: KeepOwn, args: () => ({}) });

const Message = UiSchema.TaggedEnum({ Kept: {} });

export const SecondStepEnding = Html.component({
  name: "SecondStepEnding",
  props: Schema.Struct({ at: Schema.DateTimeUtc }),
  model: Schema.Struct({ isKept: Schema.Boolean }),
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => ({ isKept: false }),
    update: { Kept: () => ({ isKept: true }) },
    view: (h, { isKept }) => {
      const { format, messages } = h.reads.words;
      const { recover: own } = messages.entrance;
      return h.div
        .class(isKept ? "notice notice-good" : "notice notice-warn")
        .attr("role", "status")
        .children(
          Icon(h, isKept ? "check" : "warning"),
          h.p(isKept ? own.kept : own.endsAt(format.instant(h.props.at))),
          !isKept &&
            KeepButton(h, { props: { subject: null, label: own.keep }, onEmit: { Done: () => Message.Kept() } }),
        );
    },
  })
  .pipe(Component.provide(KeepOwn.layer));
