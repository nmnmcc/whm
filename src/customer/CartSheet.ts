/**
 * The cart, at the side of whichever page is open. The address says that it is
 * open, behind that of the page, which the server never learns: it knows
 * nothing of a cart.
 */
import { Effect, Layer, Schema, Stream } from "effect";
import { Command, Component, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Dialog } from "#components/Dialog";
import { Arriving } from "#components/Loaded";
import { Words } from "#components/Words";

import { Texts } from "./Texts.ts";

const CartContents = Component.lazy("CartContents", () =>
  import("./pages/store/CartContents.ts").then((file) => file.CartContents),
);

/** Opens it in front of the page on which a link has it. */
export const cartHref = "#cart";

/** The page that somebody is on, with this behind its address. */
const goingTo = (router: Router.Router, hash: string) =>
  Effect.suspend(() => {
    const { pathname, search } = new URL(router.location().url, "https://here.invalid");
    return Effect.asVoid(router.navigate(`${pathname}${search}${hash}`));
  });

export class OpenCart extends Command.Service<OpenCart>()("customer/OpenCart") {
  static readonly layer = this.toLayer(Effect.map(Router.Router, (router) => () => goingTo(router, cartHref)));
}
class CloseCart extends Command.Service<CloseCart>()("customer/CloseCart") {
  static readonly layer = this.toLayer(Effect.map(Router.Router, (router) => () => goingTo(router, "")));
}

const Message = UiSchema.TaggedEnum({ Moved: { isOpen: Schema.Boolean }, Closed: {} });

const moved = Subscription.make(
  "cart",
  Stream.unwrap(Router.Router.useSync(({ changes }) => changes)).pipe(
    Stream.map(({ hash }) => hash === cartHref),
    Stream.changes,
    Stream.map((isOpen) => Message.Moved({ isOpen })),
  ),
);

export const CartSheet = Html.component({
  name: "CartSheet",
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts },
  // The address of the page says it anew.
  restore: false,
})
  .make({
    init: () => ({ isOpen: false }),
    update: {
      Moved: (_, { isOpen }) => ({ isOpen }),
      Closed: ($) => $.run(CloseCart.make().pipe(Command.asNoop)),
    },
    subscriptions: () => [moved],
    view: (h, { isOpen }) => {
      const { texts, words } = h.reads;
      return Dialog(
        h,
        words,
        { title: texts.store.cart.title, isOpen, onClosed: Message.Closed() },
        h.div
          .class("front-body")
          .children(
            isOpen &&
              CartContents(h, { fallback: () => Arriving(h, words), onEmit: { Closed: () => Message.Closed() } }),
          ),
      );
    },
  })
  .pipe(Component.provide(Layer.mergeAll(OpenCart.layer, CloseCart.layer)));
