/** The number of a browser that waits to be let in. Once it is, it goes on by itself. */
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Countdown } from "#components/Countdown";
import { Failure } from "#components/Failure";
import { Facts, Status } from "#components/Show";
import { failed, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { Recovery } from "#domain/LettingIn";

import { AskToBeLetIn, EnterLetIn } from "./Begun.ts";

const AskButton = Action.make("AskToBeLetIn", Realm, {
  command: AskToBeLetIn,
  args: (realm) => ({ params: { realm } }),
});

const Entered = UiSchema.TaggedEnum({ Entered: {} });
const Going = UiSchema.TaggedEnum({ Entered: {}, Failed: { failure: Failure } });

/** Goes on as soon as it is there. */
const Entering = Html.component({
  name: "Entering",
  props: Schema.Struct({ realm: Realm }),
  model: Submission,
  message: Going,
  events: Entered,
  reads: { words: Words },
}).make({
  init: ($) =>
    $.set(pending).run(
      EnterLetIn.make({ params: { realm: $.props.realm } }).pipe(
        Command.match({ onSuccess: () => Going.Entered(), onFailure: (failure) => Going.Failed({ failure }) }),
      ),
    ),
  update: ($, message) =>
    Going.match(message, {
      Entered: () => $.emit(Entered.Entered()),
      Failed: ({ failure }) => failed(failure),
    }),
  view: (h, submission) => h.div(Outcome(h, h.reads.words, submission)),
});

export const Waiting = Html.component({
  name: "Waiting",
  props: Schema.Struct({ realm: Realm, waiting: Schema.toType(Recovery.fields.waiting) }),
  model: Schema.Null,
  message: Entered,
  events: Entered,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: { Entered: ($) => $.emit(Entered.Entered()) },
    view: (h) => {
      const { words } = h.reads;
      const { realm, waiting } = h.props;
      const { code, recover: own } = words.messages.entrance;
      return h.div.class("stack").children(
        waiting !== null &&
          h.div.class("waiting").children(
            h.p
              .class("waiting-number")
              .attr("aria-label", own.number(`${waiting.number}`))
              .children(`${waiting.number}`),
            Facts(h, [
              [
                own.state,
                h.span
                  .attr("role", "status")
                  .children(waiting.isLetIn ? Status(h, "good", own.isLetIn) : Status(h, "warn", own.waits)),
              ],
              [
                code.valid,
                Countdown(h, {
                  props: { until: waiting.expiresAt },
                  view: ({ seconds }) =>
                    h.span
                      .attr("role", "timer")
                      .children(
                        seconds !== null && (seconds === 0 ? code.isOver : code.left(words.format.countdown(seconds))),
                      ),
                }),
              ],
            ]),
          ),
        waiting?.isLetIn === true
          ? Entering(h, { props: { realm }, onEmit: { Entered: () => Entered.Entered() } })
          : AskButton(h, {
              props:
                waiting === null
                  ? { subject: realm, label: own.ask, look: "main" }
                  : { subject: realm, label: own.again },
            }),
      );
    },
  })
  .pipe(Component.provide([AskToBeLetIn.layer, EnterLetIn.layer]));
