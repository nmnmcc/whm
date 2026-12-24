/** How far something is that goes through the same stages every time, as bars beside each other: those behind, the one it is in, and those ahead. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

export const Stages = <M, A extends string>(
  h: Html.H<M>,
  stages: ReadonlyArray<{ readonly key: A; readonly label: string }>,
  current: A,
) => {
  const at = Array.findFirstIndex(stages, ({ key }) => key === current);
  return h.ol.class("stages").children(
    ...Array.map(stages, ({ key, label }, index) =>
      h.li
        .key(key)
        .class(at._tag === "Some" && index <= at.value && "is-reached")
        .attr("aria-current", key === current ? "step" : undefined)
        .children(label),
    ),
  );
};
