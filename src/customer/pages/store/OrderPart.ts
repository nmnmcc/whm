/** How an order is put together: how far it is, and its parts. */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Stages } from "#components/Stages";

import type { StoreTexts } from "./Shelf.ts";

export const OrderStages = <M>(h: Html.H<M>, { stages }: StoreTexts, current: keyof StoreTexts["stages"]) =>
  Stages(
    h,
    [
      { key: "configure", label: stages.configure },
      { key: "checkout", label: stages.checkout },
      { key: "done", label: stages.done },
    ],
    current,
  );

/** What it is about, and beside that what there is to choose. */
export const OrderPart = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { lang, title }: { readonly title: string; readonly lang?: string | undefined },
  ...children: C
) =>
  h.section
    .class("order-part")
    .children(h.h2.attr("lang", lang).children(title), h.div.class("stack").children(...children));
