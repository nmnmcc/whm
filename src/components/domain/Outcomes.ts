/** How it went with each of many domains, once something was done with all of them. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { DomainOutcome } from "#domain/Domains";
import { Refused } from "#domain/Errors";
import { refusalText } from "#localization/Refusals";

import { told } from "../RegistrarClient.ts";
import type { Wording } from "../Words.ts";

export class ChangeMany extends UiHttpApi.CommandService<ChangeMany>()("registrar/ChangeMany", {
  ...told,
  endpoint: "changeMany",
}) {}

/** With how many it was done, and why not with the others. */
export const Outcomes = <M>(h: Html.H<M>, { format, messages }: Wording, outcomes: ReadonlyArray<DomainOutcome>) => {
  const { together: own } = messages.registry;
  const refused = Array.flatMap(outcomes, ({ id, name, refused: why }) =>
    why === null ? [] : [{ id, name, why: refusalText(new Refused(why), messages) }],
  );
  return h.div
    .class("stack")
    .children(
      h.p(own.done(format.number(outcomes.length - refused.length))),
      refused.length > 0 &&
        h.div(
          h.p(own.notDone),
          h.ul(
            ...Array.map(refused, ({ id, name, why }) => h.li.key(id).children(own.because(format.host(name), why))),
          ),
        ),
    );
};
