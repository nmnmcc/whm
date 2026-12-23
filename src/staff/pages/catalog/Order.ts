/** The order in which things stand in the store. Each has two buttons, which work without a mouse as well. */
import { Array, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Failure } from "#components/Failure";
import type { Sender } from "#components/Form";
import { Rights } from "#components/Rights";
import { done, failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";

import { Texts } from "../../Texts.ts";

const places = { up: -1, down: 1 } as const;

/** Makes the buttons for one kind of thing. The whole order is sent each time, so that nothing depends on what was there. */
export const make = <Id extends string, IdCode, Sent, R>(
  name: string,
  id: Schema.Codec<Id, IdCode>,
  command: Sender<{ readonly payload: ReadonlyArray<Id> }, Sent, R>,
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
    reads: { words: Words, texts: Texts, rights: Rights },
  }).make({
    init: () => ({ submission: idle, place: 0 }),
    update: ($, message) =>
      Message.match(message, {
        Pressed: ({ to }) => {
          const { all, id: own } = $.props;
          const place = Array.takeWhile(all, (each) => each !== own).length + places[to];
          const neighbour = all[place];
          if ($.model.submission._tag === "Pending" || neighbour === undefined) return $.model;
          const payload = Array.map(all, (each) => (each === own ? neighbour : each === neighbour ? own : each));
          return $.set({ submission: pending, place: place + 1 }).run(
            command.make({ payload }).pipe(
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
      const { rights, texts, words } = h.reads;
      if (!rights.may()) return h.span.attr("hidden", "");
      const { order } = texts.catalog;
      const { all, id: own, label } = h.props;
      const { count } = words.format;
      const isDone = submission._tag === "Done";
      const button = (to: "down" | "up", sign: string, isLast: boolean) =>
        h.button
          .class("button button-small")
          .attrs({
            type: "button",
            "aria-label": order[to](label),
            "aria-disabled": isLast || submission._tag === "Pending" ? "true" : undefined,
          })
          .on("click", Message.Pressed({ to }))
          .children(sign);
      return h.div.class("action").children(
        h.div
          .class("order")
          .children(button("up", "↑", all[0] === own), button("down", "↓", all[all.length - 1] === own)),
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
