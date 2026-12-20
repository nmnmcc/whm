/** Short lists have the form for one of their entries, or for a new one, in front of them. The address says which is open. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Front } from "./Front.ts";
import { Head } from "./Record.ts";

/** The title of a page, with the button that adds something to what it lists, and a line about what that is for. */
export const Heading = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  title: C,
  add: { readonly label: string; readonly href: string },
  about?: string,
) =>
  Head(h, {
    title,
    about,
    actions: [LinkButton(h, { label: add.label, icon: "add", color: "filled", href: add.href })],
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
