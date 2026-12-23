/** Short lists have the form for one of their entries, or for a new one, in front of them. The address says which is open. */
import { Array, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Front } from "./Front.ts";
import { Opening } from "./Opening.ts";
import { Head } from "./Record.ts";

/** The title of a page, with the button that adds something to what it lists, and a line about what that is for. */
export const Heading = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  title: C,
  add: {
    readonly label: string;
    readonly href: string;
    /** Another button of the page is what matters most there, such as one for the entry that is open beside a list. */
    readonly isSide?: boolean;
  },
  about?: string,
) =>
  Head(h, {
    title,
    about,
    // Who may not add anything does not see the button.
    actions: [
      Opening(h, {
        props: { label: add.label, href: add.href, look: add.isSide === true ? "side" : "main", icon: "add" },
      }),
    ],
  });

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
    props: {
      title: isNew ? forms.adding.title : entry === undefined ? null : forms.changing.title,
      name: "edit",
    },
    slots: {
      form: h.div
        .key(edit ?? "none")
        .children(isNew ? forms.adding.form() : entry === undefined ? null : forms.changing.form(entry)),
    },
  });
};

/** The question that is asked before one of them goes, such as what takes its place. */
export const Removing = <M, A extends { readonly id: string }, Form extends View.Content<M, any>>(
  h: Html.H<M>,
  remove: string | undefined,
  entries: ReadonlyArray<A>,
  asking: { readonly title: (entry: A) => string; readonly form: (entry: A) => Form },
) => {
  const entry = Option.getOrUndefined(Array.findFirst(entries, ({ id }) => id === remove));
  return Front(h, {
    props: { title: entry === undefined ? null : asking.title(entry), name: "remove" },
    slots: {
      form: h.div.key(remove ?? "none").children(entry === undefined ? null : asking.form(entry)),
    },
  });
};
