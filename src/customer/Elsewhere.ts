/**
 * The buttons with which visitors sign in at another service, or make an account
 * with it. Only for where there is one.
 */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Failure } from "#components/Failure";
import { Leave } from "#components/Leave";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Slug } from "#domain/Text";

import { commands, queries } from "./Client.ts";
import { Visit } from "./Visit.ts";

class SetOut extends UiHttpApi.CommandService<SetOut>()("customer/SetOut", {
  ...commands,
  group: "elsewhere",
  endpoint: "setOut",
  // The browser goes to the service.
  invalidates: () => [],
}) {}

/** What a service has told of whoever has come back from it with an account there that nobody has connected yet. */
export class GetNewcomer extends UiHttpApi.QueryService<GetNewcomer>()("customer/GetNewcomer", {
  ...queries,
  group: "elsewhere",
  endpoint: "newcomer",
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
  reads: { words: Words, visit: Visit },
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
      const { visit, words } = h.reads;
      return h.div.class("stack").children(
        h.div.class("even").children(
          ...Array.map(visit.site.signInWith, ({ name, slug }) =>
            Button(h, {
              label: name,
              isBusy: submission._tag === "Pending",
              onPress: Message.Chosen({ slug }),
            }).key(slug),
          ),
        ),
        Outcome(h, words, submission),
      );
    },
  })
  .pipe(Component.provide(SetOut.layer));
