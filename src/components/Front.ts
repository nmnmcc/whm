/**
 * A form in front of the page that it belongs to. The address says whether it
 * is open, so that the way back closes it. To close it is a step like any
 * other, before which whoever has entered something is asked.
 */
import { Effect, Schema } from "effect";
import { Command, Component, Router, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Dialog } from "./Dialog.ts";
import { Question, Unsaved } from "./Unsaved.ts";
import { Words } from "./Words.ts";

/** Leads to the page without what is in front of it. A form that was sent just now has time to tell that nothing is lost. */
export class Close extends Command.Service<Close>()("Close", { args: { name: Schema.String } }) {
  static readonly layer = this.toLayer(
    Effect.map(Router.Router, (router) => ({ name }) => {
      const { pathname, searchParams } = new URL(router.location().url, "https://here.invalid");
      searchParams.delete(name);
      return Effect.asVoid(router.navigate(searchParams.size === 0 ? pathname : `${pathname}?${searchParams}`));
    }),
  );
}

const Message = UiSchema.TaggedEnum({ Closed: {} });

const Props = Schema.Struct({
  /** What the form is about, or null while it is not open. */
  title: Schema.NullOr(Schema.String),
  /** What the address has as long as it is open, such as `edit` or `form`. */
  name: Schema.String,
});

const Window = Html.component({
  name: "Front",
  props: Props,
  model: Schema.Null,
  message: Message,
  reads: { words: Words },
  slots: ["form"],
})
  .make({
    init: () => null,
    update: { Closed: ($) => $.run(Close.make({ name: $.props.name }).pipe(Command.asNoop)) },
    view: (h) =>
      Dialog(
        h,
        h.reads.words,
        { title: h.props.title ?? "", isOpen: h.props.title !== null, onClosed: Message.Closed() },
        h.slots.form,
        // A page can have several, and only the one that is open is asked about.
        h.props.title !== null && Question(h, { props: { of: "front" } }),
      ),
  })
  .pipe(Component.provide(Close.layer));

/** What a page puts into it looks for what is around it at the page, so the page itself puts what listens to its forms around them. */
export const Front = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  {
    key,
    props,
    slots: { form },
  }: {
    /** Tells it from the others on its page. */
    readonly key?: string;
    readonly props: typeof Props.Type;
    readonly slots: { readonly form: C };
  },
) =>
  Window(h, {
    key: key ?? props.name,
    props,
    slots: {
      form: Unsaved(h, {
        props: { isInFront: true, title: props.title },
        view: () => h.div.class("front-body").children(form),
      }),
    },
  });
