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
  /** All that the others know is asked for anew. */
  Renewed: {},
});

/** Whether the page of something that is gone is still there, or has just been left. */
const Leaving = Schema.Literals(["nothing", "underway", "left"]);

/**
 * Stands around all pages, and leads on from one whose thing is gone. The page itself cannot, as whatever it does ends
 * with it.
 *
 * Until the others are asked again, a list still has that thing. What shows something of a list by itself waits for as
 * long.
 */
export const GoingOn = Component.define({
  name: "GoingOn",
  model: Schema.Struct({ leaving: Leaving }),
  message: Message,
  shares: { value: ({ model }) => model, receives: ["Gone", "Renewed"] },
}).make({
  init: () => ({ leaving: "nothing" }),
  update: {
    Gone: ($, { href }) => $.set({ leaving: "underway" }).run(GoOn.make({ href }).pipe(Command.as(Message.Left()))),
    Left: () => ({ leaving: "left" }),
    Renewed: ($) => ($.model.leaving === "left" ? { leaving: "nothing" } : $.model),
  },
});

/** What a page tells `GoingOn` once its thing is gone. */
export const goneTo = (href: string) => Message.Gone({ href });

const Turn = UiSchema.TaggedEnum({ Arrived: {}, Renewed: {} });
const Renewed = UiSchema.TaggedEnum({ Renewed: {} });

/** Makes all that the pages know old, once nobody is on the way any more. */
const Renewing = Html.component({
  name: "Renewing",
  model: Schema.Null,
  message: Turn,
  events: Renewed,
}).make({
  init: ($) => $.set(null).run(Arrive.make({}).pipe(Command.as(Turn.Arrived()))),
  update: {
    Arrived: ($) => $.run(Renew.make({}).pipe(Command.as(Turn.Renewed()))),
    Renewed: ($) => $.emit(Renewed.Renewed()),
  },
  view: (h) => h.span,
});

const Renewals = UiSchema.TaggedEnum({ Renewed: { count: Schema.Int } });

/**
 * Has all that the pages know asked for again after a change. Not as long as somebody is on the way to another page or is
 * asked whether to go there, and not before they have left a page whose thing is gone.
 *
 * It is a part of the page, although nobody sees it: a step to which a command leads begins with the next drawing, so
 * whoever wants to leave is on the way once this is drawn.
 */
export const Renewal = Html.component({
  name: "Renewal",
  model: Schema.Struct({
    /** How many changes there were when all was made old the last time. */
    count: Schema.Int,
  }),
  message: Renewals,
  reads: { going: GoingOn, unsaved: Unsaved },
  queries: { changes: { query: Changes, args: () => ({}) } },
}).make({
  init: () => ({ count: 0 }),
  update: { Renewed: ($, { count }) => $.set({ count }).send(GoingOn, Message.Renewed()) },
  view: (h, { count: before }) => {
    const { going, unsaved } = h.reads;
    const count = Option.getOrElse(AsyncResult.value(h.queries.changes), () => 0);
    const isDue = going.leaving === "left" || (going.leaving === "nothing" && count > before);
    return h.span.attr("hidden", "").children(
      isDue &&
        unsaved.asksFor === "nothing" &&
        Renewing(h, {
          key: `${count}`,
          onEmit: { Renewed: () => Renewals.Renewed({ count }) },
        }),
    );
  },
});

export const layer = Layer.mergeAll(GoOn.layer, Arrive.layer, noting, Changes.layer, Renew.layer).pipe(
  Layer.provide(Departure.layer),
);
