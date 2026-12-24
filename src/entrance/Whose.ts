/** Whose sign-in it is that is under way. Whoever is somebody else begins anew. */
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Failure } from "#components/Failure";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { Email } from "#domain/Text";

import { StartAnew } from "./Begun.ts";

const Message = UiSchema.TaggedEnum({ Pressed: {}, Failed: { failure: Failure } });

export const Whose = Html.component({
  name: "Whose",
  props: Schema.Struct({ realm: Realm, email: Schema.toType(Email) }),
  model: Submission,
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => idle,
    update: ($, message) =>
      Message.match(message, {
        Pressed: () =>
          $.set(pending).run(
            StartAnew.make({ params: { realm: $.props.realm } }).pipe(
              Command.match({
                // What was there is gone then, and this with it.
                onSuccess: () => Component.noop,
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
        Failed: ({ failure }) => failed(failure),
      }),
    view: (h, submission) => {
      const { words } = h.reads;
      return h.div.class("stack").children(
        h.div.class("whose").children(
          h.span(h.props.email),
          Button(h, {
            label: words.messages.entrance.code.change,
            look: "text",
            isBusy: submission._tag === "Pending",
            onPress: Message.Pressed(),
          }),
        ),
        Outcome(h, words, submission),
      );
    },
  })
  .pipe(Component.provide(StartAnew.layer));
