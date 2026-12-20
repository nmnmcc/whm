/** Short lists have the form for one of their entries, or for a new one, above them. The address says which is open. */
import { Array, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Opening } from "./Opening.ts";

/** The title of a page, with the button that adds something to what it lists. */
export const Heading = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  title: C,
  add: { readonly label: string; readonly href: string },
) => h.div.class("row-apart").children(title, Opening(h, { props: { ...add, look: "primary" } }));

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
) =>
  edit === "new"
    ? h.section.key("new").class("card stack").children(h.h2(forms.adding.title), forms.adding.form())
    : Option.match(
        Array.findFirst(entries, ({ id }) => id === edit),
        {
          onNone: () => null,
          onSome: (entry) =>
            h.section
              .key(entry.id)
              .class("card stack")
              .children(h.h2(forms.changing.title), forms.changing.form(entry)),
        },
      );
