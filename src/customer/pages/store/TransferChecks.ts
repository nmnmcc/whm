/** Whether a domain can come here from another registrar, as far as its registry tells. */
import { Array, Match, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import type { Wording } from "#components/Words";
import { addDays, addYears, type CalendarDate } from "#domain/CalendarDate";
import { extensionOf, HostName, isGeneric } from "#domain/Text";
import { type DomainRecord, transferChecks } from "#domain/Whois";

import { LookUpDomain } from "./Queries.ts";
import type { StoreTexts } from "./Shelf.ts";

type Found = AsyncResult.AsyncResult<DomainRecord, unknown>;

/** What the registry says of a name while it is typed. Nothing is asked before it can be one. */
export const RegistryRecord = Html.component({
  name: "RegistryRecord",
  props: Schema.Struct({ name: Schema.NullOr(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    record: {
      query: LookUpDomain,
      dropPrevious: true,
      debounce: "1 second",
      args: ({ props: { name } }) =>
        pipe(
          Schema.decodeUnknownOption(HostName)(name),
          Option.filter((host) => Option.isSome(extensionOf(host))),
          Option.map((host) => ({ params: { name: host } })),
          Option.getOrUndefined,
        ),
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries }) => queries.record });

/** Whether the registry would not let the name go today, or does not know it. */
export const isStuck = (found: Found, today: CalendarDate): boolean =>
  Option.exists(
    AsyncResult.value(found),
    Match.valueTags({
      Unregistered: () => true,
      Registered: (record) => Array.some(transferChecks(record, today), ({ isPassed }) => !isPassed),
      Written: () => false,
      Unknown: () => false,
    }),
  );

/** The registry gives a registrar five days to let a name go, and the order needs a little time before. */
const longest = 7;

export const TransferChecks = <M>(
  h: Html.H<M>,
  words: Wording,
  { domain: { arrival } }: StoreTexts,
  found: Found,
  years: number,
) => {
  const { format, messages, today } = words;
  const { whois } = messages.registry;
  return Option.match(AsyncResult.value(found), {
    onNone: () => null,
    onSome: Match.valueTags({
      Unregistered: () => h.p.class("notice notice-warn").children(whois.unregistered),
      // Without an answer that can be read, the present registrar has the last word.
      Written: () => null,
      Unknown: () => null,
      Registered: (record) =>
        h.div.class("stack").children(
          Table(h, words, {
            rows: transferChecks(record, today),
            key: ({ check }) => check,
            empty: { add: null },
            isNarrow: true,
            columns: [
              { name: arrival.check, cell: ({ check }) => arrival.checks[check] },
              {
                name: arrival.found,
                cell: ({ check, day, hindrances }) =>
                  Array.isReadonlyArrayNonEmpty(hindrances)
                    ? h.span.attr("lang", "en").children(format.list(hindrances))
                    : day === null
                      ? check === "lock"
                        ? arrival.none
                        : "–"
                      : format.day(day),
              },
              {
                name: arrival.result,
                cell: ({ isPassed }) =>
                  Status(h, isPassed ? "good" : "bad", isPassed ? arrival.passed : arrival.failed),
              },
            ],
          }),
          // Only registries of generic extensions have the same terms everywhere.
          !isStuck(found, today) &&
            isGeneric(record.name) &&
            record.expiresOn !== null &&
            Timeline(h, words, arrival.payment, [
              [arrival.until, addDays(today, longest)],
              [arrival.expiry, addYears(record.expiresOn, years)],
            ]),
        ),
    }),
  });
};
