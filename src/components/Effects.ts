/** What follows from something that is about to be done: what money moves, who is written to, what is deleted. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Icon, type IconName } from "./Icon.ts";
import type { Wording } from "./Words.ts";

/** One of them in a noun, with the amount, the address or the day behind it. There are three at most. */
export interface Effect {
  readonly icon: IconName;
  readonly name: string;
  readonly end?: string;
}

export const Effects = <M>(
  h: Html.H<M>,
  { messages: { common } }: Pick<Wording, "messages">,
  effects: ReadonlyArray<Effect>,
) =>
  h.section
    .class("card stack")
    .children(
      h.h2(common.effects),
      h.ul
        .class("effects")
        .children(
          ...Array.map(effects, ({ end = "", icon, name }) =>
            h.li
              .key(name)
              .children(Icon(h, icon), h.span.class("effects-name").children(name), end !== "" && h.span.children(end)),
          ),
        ),
    );
