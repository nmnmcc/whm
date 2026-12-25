/** The order in which things stand. Each has its place, and two buttons, which work without a mouse as well. */
import { Array, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "./Button.ts";
import { Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { Rights } from "./Rights.ts";
import { done, failed, idle, Outcome, pending, Submission } from "./Submission.ts";
import { Words } from "./Words.ts";

const places = { up: -1, down: 1 } as const;

/** Makes the buttons for one kind of thing. The whole order is sent each time, so that nothing depends on what was there. */
export const make = <Id extends string, IdCode, About, AboutCode, Args, Sent, R>(
  name: string,
  { about, id }: { readonly id: Schema.Codec<Id, IdCode>; readonly about: Schema.Codec<About, AboutCode> },
  {
    args,
    command,
  }: {
    readonly command: Sender<Args, Sent, R>;
    readonly args: (ids: ReadonlyArray<Id>, about: About) => Args;
  },
) => {
  const Message = UiSchema.TaggedEnum({
    Pressed: { to: Schema.Literals(["up", "down"]) },
    Done: {},
    Failed: { failure: Failure },
  });
  return Html.component({
    name,
    props: Schema.Struct({
      id,
      /** Whose order it is, if there are several. */
      about,
      /** Everything that has an order with it, in the order of now. */
      all: Schema.Array(id),
      label: Schema.String,
    }),
    model: Schema.Struct({
      submission: Submission,
      /** The place that it was moved to, counted from one. */
      place: Schema.Int,
    }),
    message: Message,
    reads: { words: Words, rights: Rights },
  }).make({
    init: () => ({ submission: idle, place: 0 }),
    update: ($, message) =>
      Message.match(message, {
        Pressed: ({ to }) => {
          const { about: whose, all, id: own } = $.props;
          const place = Array.takeWhile(all, (each) => each !== own).length + places[to];
          const neighbour = all[place];
          if ($.model.submission._tag === "Pending" || neighbour === undefined) return $.model;
          const arranged = Array.map(all, (each) => (each === own ? neighbour : each === neighbour ? own : each));
          return $.set({ submission: pending, place: place + 1 }).run(
            command.make(args(arranged, whose)).pipe(
              Command.match({
                onSuccess: () => Message.Done(),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          );
        },
        Done: () => ({ ...$.model, submission: done }),
        Failed: ({ failure }) => ({ ...$.model, submission: failed(failure) }),
      }),
    view: (h, { place, submission }) => {
      const { rights, words } = h.reads;
      const { places: order } = words.messages.common;
      const { all, id: own, label } = h.props;
      const { count } = words.format;
      const now = Array.takeWhile(all, (each) => each !== own).length + 1;
      const isDone = submission._tag === "Done";
      const button = (to: "down" | "up", last: number) =>
        IconButton(h, {
          icon: to,
          label: order[to](label),
          isBare: true,
          isOff: rights.looksOnly || now === last || submission._tag === "Pending",
          onPress: Message.Pressed({ to }),
        });
      return h.div.class("action").children(
        h.div
          .class("order")
          .children(
            h.span.class("order-place").children(count(now).text),
            rights.may() && button("up", 1),
            rights.may() && button("down", all.length),
          ),
        // Whoever sees the list sees where it went.
        h.p
          .class("unseen")
          .attr("role", "status")
          .children(isDone && order.place(label, count(place), count(all.length))),
        Outcome(h, words, isDone ? idle : submission),
      );
    },
  });
};
