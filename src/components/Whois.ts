/** What the registry of an extension says of a name, as customers and staff see it. */
import { Array, Match } from "effect";
import type { Html } from "effect/ui/html";

import type { DomainRecord } from "#domain/Whois";

import { Facts } from "./Show.ts";
import type { Wording } from "./Words.ts";

export const Whois = <M>(h: Html.H<M>, { format, messages }: Wording, record: DomainRecord) => {
  const { whois } = messages.registry;
  const { common } = messages;
  return Match.valueTags(record, {
    Unregistered: () => h.p(whois.unregistered),
    Unknown: () => h.p(whois.unknown),
    // The registry wrote it; it is text, and keeps its lines.
    Written: ({ text }) =>
      h.div.class("stack").children(h.p(whois.written), h.pre.attr("tabindex", "0").children(text)),
    Registered: (found) =>
      h.div.class("stack").children(
        Facts(h, [
          [whois.registrar, found.registrar ?? whois.hidden],
          [whois.registrant, found.registrant ?? whois.hidden],
          [whois.registeredOn, found.registeredOn === null ? null : format.day(found.registeredOn)],
          [whois.changedOn, found.changedOn === null ? null : format.day(found.changedOn)],
          [whois.transferredOn, found.transferredOn === null ? null : format.day(found.transferredOn)],
          [whois.expiresOn, found.expiresOn === null ? null : format.day(found.expiresOn)],
          [whois.statuses, format.list(found.statuses)],
          [whois.nameservers, format.list(Array.map(found.nameservers, format.host))],
          [whois.isSigned, found.isSigned ? common.yes : common.no],
        ]),
      ),
  });
};
