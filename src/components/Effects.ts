/** What follows from something that is about to be done: what money moves, who is written to, what is deleted. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Icon, type IconName } from "./Icon.ts";
import type { Wording } from "./Words.ts";

/** One of them in a noun, with the amount, the address or the day behind it. */
export interface Effect {
  readonly icon: IconName;
  readonly name: string;
  readonly end?: string;
  /** What it is until then, if that changes. */
  readonly before?: string;
}

/** So many are read before a button is pressed. More of them are only counted, so the weightiest come first. */
const most = 3;

export const Effects = <M>(
  h: Html.H<M>,
  { format, messages: { common } }: Pick<Wording, "format" | "messages">,
  effects: ReadonlyArray<Effect>,
) =>
  h.section.class("effects").children(
    h.h3(common.effects),
    h.ul.children(
      ...Array.map(Array.take(effects, most), ({ before, end = "", icon, name }, index) =>
        h.li
          // Two services can have the same name.
          .key(`${index}`)
          .children(
            Icon(h, icon),
            h.span(name),
            end !== "" && h.span.class("number").children(before !== undefined && [h.s(before), " → "], end),
          ),
      ),
    ),
    effects.length > most && h.p.class("faint").children(common.moreEffects(format.number(effects.length - most))),
  );
