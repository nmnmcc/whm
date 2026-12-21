/**
 * The buttons with which visitors sign in at another service, or make an account
 * with it. Only for where there is one.
 */
import { Button } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Failure } from "#components/Failure";
import { Leave } from "#components/Leave";
import { busy, failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Slug } from "#domain/Text";

import { commands } from "./Client.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

class SetOut extends UiHttpApi.CommandService<SetOut>()("customer/SetOut", {
  ...commands,
  group: "elsewhere",
  endpoint: "setOut",
  // The browser goes to the service.
  invalidates: () => [],
}) {}

const Message = UiSchema.TaggedEnum({
  Chosen: { slug: Slug },
  Away: { url: Schema.String },
  Failed: { failure: Failure },
});

export const Elsewhere = Html.component({
  name: "Elsewhere",
  props: Schema.Struct({
    /** Where whoever comes back goes on. */
    next: Schema.String,
  }),
  model: Submission,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => idle,
    update: ($, message) =>
      Message.match(message, {
        Chosen: ({ slug }) =>
          $.model._tag === "Pending"
            ? $.model
            : $.set(pending).run(
                SetOut.make({ params: { slug }, payload: { next: $.props.next } }).pipe(
                  Command.match({
                    onSuccess: ({ url }) => Message.Away({ url }),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                ),
              ),
        Away: ({ url }) => $.run(Leave.make({ to: url }).pipe(Command.asNoop)),
        Failed: ({ failure }) => failed(failure),
      }),
    view: (h, submission) => {
      const { texts, visit, words } = h.reads;
      const { signInWith } = visit.site;
      const own = texts.entrance.elsewhere;
      return h.div.class("stack").children(
        h.p(own.or),
        h.div.class("row").children(
          ...Array.map(signInWith, ({ name, slug }) =>
            Button(h, {
              label: own.with(name),
              color: "outlined",
              disabled: submission._tag === "Pending",
              softDisabled: true,
              onPress: Message.Chosen({ slug }),
            })
              .key(slug)
              .attr("aria-busy", busy(submission)),
          ),
        ),
        Outcome(h, words, submission),
      );
    },
  })
  .pipe(Component.provide(SetOut.layer));
