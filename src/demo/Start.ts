/**
 * What is seen while the world opens, which takes some seconds: what there
 * will be, and how far it is. Whoever chooses a place meanwhile goes there as
 * soon as it is open.
 */
import { Card, CardAction } from "@nmnmcc/material/Card";
import { Icon } from "@nmnmcc/material/Icon";
import { LinearProgress } from "@nmnmcc/material/Progress";
import type { Html } from "effect/ui/html";

import { type Progress, Step } from "./Stage.ts";
import type { Texts } from "./Texts.ts";

/** The places that someone can look at, with the icon of each. */
export const places = { shop: "storefront", office: "support_agent", mails: "mail" } as const;
export type Place = keyof typeof places;

export const Start = <M>(
  h: Html.H<M>,
  { opening, ...words }: Texts,
  {
    chosen,
    onChose,
    progress,
  }: { readonly progress: Progress; readonly chosen: Place | null; readonly onChose: (place: Place) => M },
) => {
  const step = progress._tag === "Open" ? null : progress.step;
  const door = (place: Place) =>
    Card(h, { variant: "filled" })
      .key(place)
      .class("door")
      .children(
        CardAction(h, { label: words[place], onPress: onChose(place) }).attr(
          "aria-pressed",
          chosen === place ? "true" : "false",
        ),
        Icon(h, places[place], { filled: true }),
        chosen === place && Icon(h, "check_circle", { filled: true }).class("door-chosen"),
        h.h2(words[place]),
        h.p(opening.places[place]),
      );
  return h.main.class("start").children(
    h.p.class("start-brand").children("wsctl"),
    h.h1(opening.title),
    h.p.class("start-about").children(opening.about),
    h.div.class("start-progress").children(
      h.p.attr("role", "status").children(step === null ? opening.where : opening.steps[step]),
      LinearProgress(h, {
        label: step === null ? opening.where : opening.steps[step],
        // In the middle of a step, as nobody knows more.
        value: step === null ? 100 : (100 * (Step.literals.indexOf(step) + 0.5)) / Step.literals.length,
        variant: "wavy",
        thickness: 8,
      }),
    ),
    h.div.class("doors").children(door("shop"), door("office"), door("mails")),
    h.p.class("start-time").children(Icon(h, "schedule"), h.span(opening.time)),
  );
};
