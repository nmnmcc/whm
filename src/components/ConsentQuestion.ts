/**
 * What visitors are asked about the scripts of other makers: who gets what of them. The pages ask it, and staff see it
 * beside the rules for these scripts.
 */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { learntBy, type OtherScript } from "#domain/Others";

import { Facts } from "./Show.ts";
import type { Wording } from "./Words.ts";

export const ConsentQuestion = <M>(
  h: Html.H<M>,
  { format, messages }: Wording,
  scripts: ReadonlyArray<OtherScript>,
) => {
  const { others: own } = messages;
  return h.div.class("stack").children(
    ...Array.map(scripts, (script) =>
      h.div
        .class("stack")
        .key(script.name)
        .children(
          h.strong(script.name),
          Facts(h, [
            [own.provider, format.list(script.hosts)],
            [
              own.data,
              // One below the other, as in one sentence it could be misread what belongs together.
              h.div
                .class("value-lines")
                .children(...Array.map(learntBy(script), (what) => h.div.key(what).children(own.learnt[what]))),
            ],
          ]),
        ),
    ),
  );
};
