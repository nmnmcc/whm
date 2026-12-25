/** Leads on from a page after the thing that it was about is gone, and asks for everything again after a change. */
import { Effect, Layer, Option, Ref, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Changes, Renew } from "./Everything.ts";
import { Departure, noting } from "./Leave.ts";
import { Unsaved } from "./Unsaved.ts";

/** Leads to another page, and ends once that is there. */
class GoOn extends Command.Service<GoOn>()("GoOn", { args: { href: Schema.String } }) {
  static readonly layer = this.toLayer(
    Effect.map(Router.Router, (router) =>
      Effect.fnUntraced(function* ({ href }: { readonly href: string }) {
        const { seq } = router.location();
        const outcome = yield* router.navigate(href, { replace: true });
        // Whoever is there already stays, and sees what has become of it.
        if (outcome === "navigated" && router.location().seq === seq) return;
        // If something on the page is not saved, somebody is asked first, and as long as they stay it is still there.
        yield* router.settled.pipe(
          Stream.filter(({ location }) => location.seq > seq),
          Stream.runHead,
        );
      }),
    ),
  );
}

/** Ends once the page is there to which somebody is on the way. */
class Arrive extends Command.Service<Arrive>()("Arrive", {}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const departure = yield* Departure;
      // Nobody is on the way to where they began, and the router need not tell of that either.
      const begun = router.location().seq;
      return Effect.fnUntraced(function* () {
        const { seq } = router.location();
        if (yield* Ref.get(departure)) {
          // A page that goes away asks for nothing any more. One that is there after a while is one to which somebody came back.
          yield* Effect.sleep("10 seconds");
          yield* Ref.set(departure, false);
        } else if (seq !== begun) {
          yield* router.settled.pipe(
            Stream.filter(({ location }) => location.seq >= seq),
            Stream.runHead,
          );
        }
      });
    }),
  );
}

const Message = UiSchema.TaggedEnum({
  /** The thing of the page is gone. */
  Gone: { href: Schema.String },
  /** The page has gone as well. */
  Left: {},
  /** All that the pages know is asked for anew, up to that change. */
  Asked: { count: Schema.Int },
  /** All of that is there. */
  Answered: { count: Schema.Int },
});

/** Whether the page of something that is gone is still there, or has just been left. */
const Leaving = Schema.Literals(["nothing", "underway", "left"]);

/**
 * Stands around all pages, and leads on from one whose thing is gone. The page itself cannot, as whatever it does ends
 * with it.
 *
 * Until the others have answered again, a list still has that thing. What shows something of a list by itself waits for
 * as long. What was changed on a page and shows at once goes on to show for as long, too (`Wish.ts`).
 */
export const GoingOn = Component.define({
  name: "GoingOn",
  model: Schema.Struct({
    leaving: Leaving,
    /** How many changes there were when all was asked for the last time, and when the last answers were asked for. */
    asked: Schema.Int,
    answered: Schema.Int,
  }),
  message: Message,
  shares: { value: ({ model }) => model, receives: ["Gone", "Asked", "Answered"] },
}).make({
  init: () => ({ leaving: "nothing", asked: 0, answered: 0 }),
  update: {
    Gone: ($, { href }) =>
      $.set({ ...$.model, leaving: "underway" }).run(GoOn.make({ href }).pipe(Command.as(Message.Left()))),
    Left: ($) => ({ ...$.model, leaving: "left" }),
    Asked: ($, { count }) => ({ ...$.model, asked: count }),
    Answered: ({ model }, { count }) => ({
      ...model,
      answered: count,
      leaving: model.leaving === "left" ? "nothing" : model.leaving,
    }),
  },
});

/** What a page tells `GoingOn` once its thing is gone. */
export const goneTo = (href: string) => Message.Gone({ href });

const Turn = UiSchema.TaggedEnum({ Arrived: {}, Released: {}, Answered: {} });
const Renewed = UiSchema.TaggedEnum({ Asked: {}, Answered: {} });

const arriving = Arrive.make({}).pipe(Command.as(Turn.Arrived()));

/**
 * Makes all that the pages know old, once nobody is on the way any more, and waits until it is there anew. It does not
 * begin while a step waits for an answer. What it has begun goes on, also if a step is stopped meanwhile: it stays on
 * the page, as what it runs would end with it.
 */
const Renewing = Html.component({
  name: "Renewing",
  props: Schema.Struct({ isHeld: Schema.Boolean }),
  /** Whether it has begun. */
  model: Schema.Boolean,
  message: Turn,
  events: Renewed,
}).make({
  init: ($) => $.set(false).run(arriving),
  onPropsChange: ({ isHeld }, previous) => (previous.isHeld && !isHeld ? Turn.Released() : undefined),
  update: ($, message) =>
    Turn.match(message, {
      Arrived: () =>
        $.model || $.props.isHeld
          ? $.model
          : $.set(true)
              .emit(Renewed.Asked())
              .run(Renew.make({}).pipe(Command.as(Turn.Answered()), Command.afterRefetch("Infinity"))),
      // Whoever was asked may have left, so somebody may be on the way again.
      Released: () => ($.model ? $.model : $.run(arriving)),
      Answered: () => $.emit(Renewed.Answered()),
    }),
  view: (h) => h.span,
});

const Renewals = UiSchema.TaggedEnum({ Asked: { count: Schema.Int }, Answered: { count: Schema.Int } });

/**
 * Has all that the pages know asked for again after a change. Not as long as somebody is on the way to another page or is
 * asked whether to go there, and not before they have left a page whose thing is gone.
 *
 * It is a part of the page, although nobody sees it: a step to which a command leads begins with the next drawing, so
 * whoever wants to leave is on the way once this is drawn.
 */
export const Renewal = Html.component({
  name: "Renewal",
  model: Schema.Null,
  message: Renewals,
  reads: { going: GoingOn, unsaved: Unsaved },
  queries: { changes: { query: Changes, args: () => ({}) } },
}).make({
  init: () => null,
  update: {
    Asked: ($, { count }) => $.send(GoingOn, Message.Asked({ count })),
    Answered: ($, { count }) => $.send(GoingOn, Message.Answered({ count })),
  },
  view: (h) => {
    const { going, unsaved } = h.reads;
    const count = Option.getOrElse(AsyncResult.value(h.queries.changes), () => 0);
    const isDue = going.leaving === "left" || (going.leaving === "nothing" && count > going.answered);
    return h.span.attr("hidden", "").children(
      isDue &&
        // What was changed meanwhile is not in the answers that are on their way, so another one begins.
        Renewing(h, {
          key: `${count}`,
          props: { isHeld: unsaved.isStopped },
          onEmit: { Asked: () => Renewals.Asked({ count }), Answered: () => Renewals.Answered({ count }) },
        }),
    );
  },
});

export const layer = Layer.mergeAll(GoOn.layer, Arrive.layer, noting, Changes.layer, Renew.layer).pipe(
  Layer.provide(Departure.layer),
);
