/** What has happened, the newest first: when, by whom, and what. Where there is little room, what it was comes first. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export interface Happening<What> {
  readonly key: string;
  /** The moment, as people read it. */
  readonly when: string;
  readonly who: string;
  readonly what: What;
}

export const Log = <M, What extends View.Children<M>[number]>(h: Html.H<M>, all: ReadonlyArray<Happening<What>>) =>
  h.div
    .class("log")
    .children(
      h.ul(
        ...Array.map(all, ({ key, what, when, who }) =>
          h.li
            .key(key)
            .children(
              h.span.class("log-what").children(what),
              h.span.class("log-who").children(who),
              h.time.class("log-when").children(when),
            ),
        ),
      ),
    );
