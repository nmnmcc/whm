/** How commission is written, and why somebody did not get it. */
import { Array, Record, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { explain } from "#components/Failure";
import type { Wording } from "#components/Words";
import type { Charge } from "#domain/Charge";
import { Refused } from "#domain/Errors";
import type { Currency } from "#domain/Money";
import { inDefault } from "#domain/OwnAmount";
import { Refusals } from "#domain/Several";

const Refusal = Refusals(Schema.String);

/** A share, or an amount in the operator's own currency, which stands first. */
export const commissionText = (
  { format }: Wording,
  [currency]: ReadonlyArray<Currency>,
  commission: Charge,
): string => {
  if (commission._tag === "Share") return format.rate(commission.rate);
  return currency === undefined ? "" : format.money({ amount: inDefault(commission.amount), currency });
};

/** Who was left as they were, by the reason. */
export const refusalsOf = <M>(
  h: Html.H<M>,
  words: Wording,
  refused: typeof Refusal.Type,
  nameOf: (id: string) => string | null,
) =>
  Array.isReadonlyArrayNonEmpty(refused) &&
  h.div
    .class("notice notice-bad")
    .attr("role", "status")
    .children(
      h.p(words.messages.common.several.refused),
      h.ul.children(
        ...Array.map(
          Record.toEntries(Array.groupBy(refused, (refusal) => explain(new Refused(refusal), words))),
          ([reason, those]) => {
            const names = Array.flatMap(Array.map(those, Struct.get("id")), (id) => Array.fromNullishOr(nameOf(id)));
            return h.li
              .key(reason)
              .children(h.strong(words.format.list(names)), Array.isReadonlyArrayNonEmpty(names) && " – ", reason);
          },
        ),
      ),
    );
