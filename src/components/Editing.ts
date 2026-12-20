/** Short lists have the form for one of their entries, or for a new one, in front of them. The address says which is open. */
import { dialogVariant } from "@nmnmcc/material/adaptive/AdaptiveDialog";
import { Adaptive } from "@nmnmcc/material/adaptive/Breakpoint";
import { LinkButton } from "@nmnmcc/material/Button";
import { Dialog } from "@nmnmcc/material/Dialog";
import { Array, Option, Schema } from "effect";
import { Command, Component, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { PatchAddress } from "./Searching.ts";
import { Words } from "./Words.ts";

/** The title of a page, with the button that adds something to what it lists. */
export const Heading = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  title: C,
  add: { readonly label: string; readonly href: string },
) =>
  h.div
    .class("heading")
    .children(title, LinkButton(h, { label: add.label, icon: "add", color: "filled", href: add.href }));

const Message = UiSchema.TaggedEnum({ Closed: {} });

/** The form in front of the page. The page stays the same when it goes. */
const Front = Html.component({
  name: "Editing",
  props: Schema.Struct({ title: Schema.NullOr(Schema.String) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words },
  slots: ["form"],
})
  .make({
    init: () => null,
    update: {
      Closed: ($) => $.run(PatchAddress.make({ patch: { edit: undefined }, isStep: true }).pipe(Command.asNoop)),
    },
    view: (h) =>
      Adaptive(h, {
        view: ({ breakpoint, root, window }) =>
          root(h.div).children(
            Dialog(h, {
              props: {
                open: h.props.title !== null,
                // It fills a small window, and stands in front of the page in others.
                variant: dialogVariant(breakpoint, window.height),
                headline: h.props.title ?? "",
                closeLabel: h.reads.words.messages.common.close,
                // What was typed would be lost by a press that missed.
                disablePointerDismissal: true,
              },
              slots: { content: [h.slots.form], actions: [], actionBar: [] },
              onEmit: { RequestedClose: () => Message.Closed(), Settled: () => undefined },
            }),
          ),
      }),
  })
  .pipe(Component.provide(PatchAddress.layer));

export const Editing = <
  M,
  A extends { readonly id: string },
  Adding extends View.Content<M, any>,
  Changing extends View.Content<M, any>,
>(
  h: Html.H<M>,
  edit: string | undefined,
  entries: ReadonlyArray<A>,
  forms: {
    readonly adding: { readonly title: string; readonly form: () => Adding };
    readonly changing: { readonly title: string; readonly form: (entry: A) => Changing };
  },
) => {
  const entry = Option.getOrUndefined(Array.findFirst(entries, ({ id }) => id === edit));
  const isNew = edit === "new";
  return Front(h, {
    props: { title: isNew ? forms.adding.title : entry === undefined ? null : forms.changing.title },
    slots: {
      form: h.div
        .key(edit ?? "none")
        .class("dialog-form stack")
        .children(isNew ? forms.adding.form() : entry === undefined ? null : forms.changing.form(entry)),
    },
  });
};
