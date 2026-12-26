/** How a domain goes on to a website that its customer has here: whoever visits it, and the mail to it. */
import { Array, Equal, Predicate, Schema } from "effect";

import { ServiceId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import type { HostName } from "./Text.ts";
import { differenceOf, Forward, type ForwardsChange, useOf, type ZoneChange, ZoneRecord } from "./Zone.ts";
import { usualTtl } from "./ZoneFile.ts";

/** Whether browsers remember the way to the website for good (301), or ask for it each time (302). */
export const WebLead = Schema.Literals(["permanent", "temporary"]);
export type WebLead = typeof WebLead.Type;

export const Lead = Schema.Struct({
  /** How whoever visits the domain, or `www` below it, is sent on. Nothing if they are not. */
  web: Schema.NullOr(WebLead),
  /** Whether the mail to each name that has mail at the website goes on to that. */
  mail: Schema.Boolean,
});
export type Lead = typeof Lead.Type;

/** One that leads nowhere is none. */
export const leads = ({ mail, web }: Lead): boolean => mail || web !== null;

/** Where a domain that is ordered goes on to. */
export const SiteLead = Schema.Struct({
  /** The website, by the service that it is. */
  serviceId: ServiceId,
  ...Lead.fields,
}).check(Schema.makeFilter(leads, expects("some_action")));
export type SiteLead = typeof SiteLead.Type;

/** What has visitors of a domain come to a website, in place of the one that its records lead to now. */
export const redirecting = (records: ReadonlyArray<ZoneRecord>, site: HostName, web: WebLead): ZoneChange => {
  const url = new URL(`https://${site}`);
  return differenceOf(records, [
    ...Array.filter(records, (record) => useOf(record) !== "website"),
    ...Array.map(["@", "www"], (host) =>
      ZoneRecord.cases.Redirect.make({ host, ttl: usualTtl, url, isPermanent: web === "permanent" }),
    ),
  ]);
};

const read = Schema.decodeOption(Forward);

const isIn = (all: ReadonlyArray<Forward>) => (forward: Forward) =>
  Array.some(all, (other) => Equal.equals(other, forward));

/** What has the mail to some names at a domain go on to the same names at a website, wherever it goes now. */
export const passingOn = (
  forwards: ReadonlyArray<Forward>,
  site: HostName,
  names: ReadonlyArray<string>,
): ForwardsChange => {
  const wanted = Array.getSomes(Array.map(names, (mailbox) => read({ mailbox, target: `${mailbox}@${site}` })));
  const isReplaced = ({ mailbox }: Forward) => Array.some(wanted, (one) => one.mailbox === mailbox);
  return {
    removed: Array.filter(forwards, (forward) => isReplaced(forward) && !isIn(wanted)(forward)),
    added: Array.filter(wanted, Predicate.not(isIn(forwards))),
  };
};
