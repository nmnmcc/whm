/**
 * What is seen while the world opens, which takes some seconds: what there
 * will be, and how far it is. Whoever chooses a place meanwhile goes there as
 * soon as it is open.
 */
import type { Html } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { name, Sign } from "#components/Sign";

import { type Progress, Step } from "./Stage.ts";
import type { Texts } from "./Texts.ts";

/** The places that someone can look at, with the icon of each. */
export const places = { shop: "cart", office: "team", mails: "mail" } as const;
export type Place = keyof typeof places;

/** Whose demo it is, with the way back to its website. */
export const Brand = <M>(h: Html.H<M>, home: string) =>
  h.a.class("start-brand").attr("href", home).children(Sign(h), name);

export const Start = <M>(
  h: Html.H<M>,
  { opening, ...words }: Texts,
  {
    chosen,
    home,
    onChose,
    progress,
  }: {
    readonly home: string;
    readonly progress: Progress;
    readonly chosen: Place | null;
    readonly onChose: (place: Place) => M;
  },
) => {
  const step = progress._tag === "Open" ? null : progress.step;
  const door = (place: Place) =>
    h.button
      .key(place)
      .class("door")
      .attrs({ type: "button", "aria-pressed": `${chosen === place}` })
      .on("click", () => onChose(place))
      .children(Icon(h, places[place]), h.strong(words[place]), h.span(opening.places[place]));
  return h.main.class("start").children(
    Brand(h, home),
    h.h1(opening.title),
    h.p.class("start-about").children(opening.about),
    h.div.class("start-progress").children(
      h.p.attr("role", "status").children(step === null ? opening.where : opening.steps[step]),
      h.progress.attrs({
        "aria-label": step === null ? opening.where : opening.steps[step],
        max: `${Step.literals.length}`,
        // In the middle of a step, as nobody knows more.
        value: `${step === null ? Step.literals.length : Step.literals.indexOf(step) + 0.5}`,
      }),
    ),
    h.div.class("doors").children(door("shop"), door("office"), door("mails")),
    h.p.class("start-time").children(Icon(h, "schedule"), h.span(opening.time)),
  );
};
