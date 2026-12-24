/** Where a domain leads: its website, its mail, and each name below it that leads on. */
import { Array, Option, Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Breaking, Moment } from "#components/Show";
import { LeadingBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";
import { forwardedBy, useOf, valueOf, type ZoneRecord } from "#domain/Zone";

import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf as serviceAt } from "../services/Address.ts";
import { hrefOf } from "./Address.ts";
import { GetDomainLook, GetForwards, GetRecords } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";

/** More of them stand on the page of the records. */
const most = 6;

interface Lead {
  readonly name: string;
  readonly use: "mail" | "other" | "website";
  readonly values: ReadonlyArray<string>;
}

/** Those records that lead somewhere, together for each name and what it is for. Texts lead nowhere. */
const leadsOf = (records: ReadonlyArray<ZoneRecord>): ReadonlyArray<Lead> =>
  Array.flatMap(
    Record.values(
      Array.groupBy(
        Array.filter(records, ({ _tag }) => _tag !== "TXT" && _tag !== "SRV"),
        (record) => `${record._tag === "MX"} ${record.host}`,
      ),
    ),
    (same) => [
      {
        name: same[0]._tag === "MX" ? `MX ${same[0].host}` : same[0].host,
        use: useOf(same[0]),
        values: Array.map(same, valueOf),
      },
    ],
  );

export const Leads = Html.component({
  name: "Leads",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    look: {
      query: GetDomainLook,
      args: ({ props: { domain }, reads: { visit } }) =>
        visit.site.looksAtDomains ? { params: { id: domain.id } } : undefined,
    },
    records: {
      query: GetRecords,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("records") ? { params: { id: domain.id } } : undefined,
    },
    forwards: {
      query: GetForwards,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("forwards") ? { params: { id: domain.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { leads: own } = texts.domains;
      const { domain } = h.props;
      const { name, website } = domain;
      const { can } = rightsOf(visit, domain);
      const look = Option.getOrNull(AsyncResult.value(h.queries.look));
      const leading = look?.leading ?? null;
      const zone = Option.getOrNull(AsyncResult.value(h.queries.records));
      const forwards = Option.getOrNull(AsyncResult.value(h.queries.forwards))?.forwards ?? [];

      const kept = zone === null || !zone.isServed || zone.records === null ? [] : leadsOf(zone.records);
      const seen: ReadonlyArray<Lead> = [{ name: "@", use: "website", values: look?.addresses ?? [] }];
      const leads = Array.some(kept, (lead) => lead.name === "@") ? kept : [...seen, ...kept];

      const target = ({ name: which, use }: Lead) =>
        which === "@" && website !== null
          ? h.a.attr("href", serviceAt(website)).children(own.website(words.translate(website.product)))
          : use === "mail"
            ? Array.isReadonlyArrayNonEmpty(forwards)
              ? own.forwards(format.count(forwardedBy(forwards).length))
              : own.mail
            : which === "@" || use === "website"
              ? own.elsewhere
              : own.byHand;
      const deed = ({ name: which, use }: Lead) => {
        const [label, href] =
          use === "mail" && can("forwards")
            ? [own.open, hrefOf(name, "forwarding")]
            : can("records")
              ? [messages.common.edit, hrefOf(name, "dns", { search: which === "@" ? "@" : which })]
              : ["", ""];
        return href !== "" && h.a.attrs({ href, "aria-label": messages.common.about(label, which) }).children(label);
      };

      return Part(
        h,
        {
          title: own.title,
          more: can("records")
            ? h.a
                .attrs({
                  href: hrefOf(name, "dns"),
                  "aria-label": messages.common.about(texts.home.allOffers, messages.registry.part.records),
                })
                .children(texts.home.allOffers)
            : null,
        },
        Table(h, words, {
          rows: Array.take(leads, most),
          key: (lead) => lead.name,
          empty: { add: null },
          columns: [
            { name: own.name, cell: (lead) => h.code(lead.name) },
            { name: own.target, cell: target },
            {
              name: own.value,
              cell: ({ values }) =>
                Array.isReadonlyArrayEmpty(values)
                  ? "–"
                  : h.div.children(
                      ...Array.map(values, (value) => h.div.key(value).children(h.code(Breaking(h, value)))),
                    ),
            },
            ...(leading === null
              ? []
              : [
                  {
                    name: texts.domains.list.status,
                    cell: (lead: Lead) => (lead.name === "@" ? LeadingBadge(h, words, leading) : "–"),
                  },
                ]),
            { name: null, cell: deed },
          ],
        }),
        look !== null &&
          h.p.class("faint small").children(texts.services.checks.checkedAt, " ", Moment(h, words, look.checkedAt)),
      );
    },
  })
  .pipe(Component.provide([GetDomainLook.layer, GetRecords.layer, GetForwards.layer]));
