/** What happens to a domain that nobody renews, along the days around its expiry, and whether its notices are enough. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { domainDaysOf, type DomainRules, type DomainStep, meetsIcann } from "#domain/DomainDays";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type DayEvent, DayLine } from "./DayLine.ts";

type Lane = "domain" | "invoices" | "mails";

const laneOf: Readonly<Record<DomainStep, Lane>> = {
  notice: "mails",
  invoice: "invoices",
  due: "invoices",
  expiry: "domain",
};

export const DomainTimeline = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rules: { readonly now: DomainRules; readonly next: DomainRules },
) => {
  const { settings: labels, setup, titles } = texts;
  const { domains: own, flow } = setup.settings;
  const names: Readonly<Record<DomainStep, string>> = {
    notice: own.notice,
    invoice: flow.invoice,
    due: flow.due,
    expiry: own.expiry,
  };
  const eventsOf = (some: DomainRules): ReadonlyArray<DayEvent<Lane>> =>
    Array.map(domainDaysOf(some), ({ day, step }) => ({ lane: laneOf[step], day, key: step, name: names[step] }));
  return h.div.class("stack").children(
    DayLine(h, words, {
      label: labels.section.domains,
      lanes: [
        ["mails", flow.lanes.mails],
        ["invoices", titles.Invoices],
        ["domain", titles.Domains],
      ],
      zero: own.expiry,
      now: eventsOf(rules.now),
      next: eventsOf(rules.next),
    }),
    h.p(meetsIcann(rules.next) ? Status(h, "good", own.enough) : Status(h, "warn", own.lacking)),
  );
};
