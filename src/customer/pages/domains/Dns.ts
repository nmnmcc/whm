/** All DNS records of a domain, how they came to be, and which name servers answer for them. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { OwnServers } from "#components/domain/OwnServers";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { SettingLines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Breaking, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";
import { addressIn } from "#domain/Site";
import { recordKey, RecordUse, typeOf, useOf, valueOf, type ZoneRecord } from "#domain/Zone";

import { addresses } from "../../Client.ts";
import { ReadHistory } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf } from "./Address.ts";
import { Tabs } from "./Frame.ts";
import { GetRecords } from "./Queries.ts";
import { RecordForm } from "./RecordForm.ts";
import { rightsOf } from "./Rights.ts";
import { Versions } from "./Versions.ts";
import { ZoneImport } from "./ZoneImport.ts";

const says = (record: ZoneRecord, text: string): boolean =>
  Array.some([record.host, valueOf(record)], (each) =>
    String.includes(String.toLowerCase(String.trim(text)))(String.toLowerCase(each)),
  );

export const Dns = Html.component({
  name: "Dns",
  props: Schema.Struct({ domain: OwnDomainView, search: CustomerRoute.cases.DomainPart.fields.search }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    zone: {
      query: GetRecords,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("records") ? { params: { id: domain.id } } : undefined,
    },
    history: {
      query: ReadHistory,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("records")
          ? { query: { about: domain.id, kind: "ZoneChanged" as const } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, registry } = messages;
      const { dns: own, pageOf } = texts.domains;
      const { domain, search } = h.props;
      const { id, name, nameservers } = domain;
      const rights = rightsOf(visit, domain);
      const { can } = rights;
      const host = format.host(name);
      const zone = Option.getOrNull(AsyncResult.value(h.queries.zone));
      const records = zone?.records ?? null;
      const latest = Option.getOrNull(
        Option.flatMap(AsyncResult.value(h.queries.history), ({ entries }) => Array.head(entries)),
      );
      const title = registry.part.records;
      const link = (label: string, what: string, href: string) =>
        h.a.attrs({ href, "aria-label": common.about(label, what) }).children(label);

      const shown = Array.filter(
        records ?? [],
        (record) =>
          (search.search === undefined || says(record, search.search)) &&
          (search.kind === undefined || record._tag === search.kind) &&
          (search.use === undefined || useOf(record) === search.use),
      );
      const edited =
        search.record === undefined || records === null
          ? null
          : Option.getOrNull(Array.findFirst(records, (record) => recordKey(record) === search.record));

      const servers = Part(
        h,
        { title: own.servers },
        SettingLines(h, [
          {
            key: "provider",
            name: own.provider,
            about: Array.isReadonlyArrayEmpty(nameservers)
              ? own.unknown
              : Array.join(Array.map(nameservers, format.host), ", "),
            end:
              can("nameservers") &&
              link(own.change, own.servers, CustomerRoute.DomainServers.href({ params: { name } })),
          },
          ...(can("hosts")
            ? [
                {
                  key: "hosts",
                  name: registry.part.hosts,
                  end: link(common.edit, registry.part.hosts, CustomerRoute.DomainHosts.href({ params: { name } })),
                },
              ]
            : []),
        ]),
      );

      return Page(h, {
        props: { title, headTitle: pageOf(title, host), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                records !== null &&
                  LinkButton(h, {
                    label: common.new,
                    icon: "add",
                    href: hrefOf(name, "dns", { form: "new" }),
                    look: "main",
                  }),
                records !== null &&
                  LinkButton(h, { label: own.import, icon: "upload", href: hrefOf(name, "dns", { form: "import" }) }),
                records !== null &&
                  LinkButton(h, {
                    label: own.export,
                    icon: "download",
                    href: addressIn(visit.site, addresses.domains.zoneFile({ params: { id } })),
                  }).attrs({ rel: "external", download: "" }),
              ],
            }),
            Tabs(h, words, texts, rights, domain, "dns"),
            can("records") &&
              Loaded(h, words, h.queries.zone, ({ isServed, kinds, others }) =>
                h.div.class("stack stack-l").children(
                  !isServed && OwnServers(h, { props: { id, name } }),
                  records !== null &&
                    h.div.class("as-is").children(
                      Figures(h, [
                        [
                          own.servers,
                          Array.isReadonlyArrayNonEmpty(nameservers)
                            ? h.div.children(
                                ...Array.map(nameservers, (server) => h.div.key(server).children(format.host(server))),
                              )
                            : own.unknown,
                        ],
                        [title, format.number(records.length + others.length)],
                        [own.changedAt, latest === null ? "–" : Moment(h, words, latest.createdAt)],
                      ]),
                      Filter(
                        h,
                        FilterText({ label: own.find, name: "search", value: search.search }),
                        FilterChoice({
                          label: own.kind,
                          name: "kind",
                          value: search.kind,
                          options: Array.map(kinds, (value) => ({ value, label: registry.records.kinds[value] })),
                        }),
                        FilterChoice({
                          label: own.use,
                          name: "use",
                          value: search.use,
                          options: Array.map(RecordUse.literals, (value) => ({ value, label: own.uses[value] })),
                        }),
                      ),
                      Table(h, words, {
                        rows: shown,
                        key: recordKey,
                        current: search.record,
                        empty: { add: null },
                        columns: [
                          { name: own.kind, cell: (record) => h.code(typeOf(record)) },
                          { name: own.name, cell: (record) => h.code(Breaking(h, record.host)) },
                          {
                            name: own.value,
                            cell: (record) => h.code.class("record-value").children(valueOf(record)),
                          },
                          {
                            name: registry.records.priority,
                            cell: (record) => ("priority" in record ? format.number(record.priority) : "–"),
                            isNumber: true,
                          },
                          { name: own.ttl, cell: ({ ttl }) => format.decimal(ttl), isNumber: true },
                          { name: own.use, cell: (record) => own.uses[useOf(record)] },
                          {
                            name: null,
                            cell: (record) =>
                              link(
                                common.edit,
                                recordKey(record),
                                hrefOf(name, "dns", { ...search, record: recordKey(record) }),
                              ),
                          },
                        ],
                      }),
                    ),
                  Array.isReadonlyArrayNonEmpty(others) &&
                    Part(
                      h,
                      { title: registry.records.others },
                      h.ul.children(...Array.map(others, (line, index) => h.li.key(`${index}`).children(h.code(line)))),
                    ),
                ),
              ),
            h.div
              .class("beside")
              .children(
                h.div
                  .class("stack stack-l")
                  .children(
                    records !== null &&
                      Loaded(h, words, h.queries.history, ({ entries }) =>
                        Versions(h, { props: { id, records, entries } }),
                      ),
                  ),
                h.aside.class("stack stack-l").children(servers),
              ),
            records !== null &&
              zone !== null &&
              h.div.class("as-is").children(
                Front(h, {
                  key: "form",
                  props: {
                    title: search.form === "new" ? own.new : search.form === "import" ? own.importing : null,
                    name: "form",
                  },
                  slots: {
                    form: h.div.children(
                      search.form === "new" &&
                        RecordForm(h, {
                          props: { id, name, kinds: zone.kinds, records, replaced: null, part: "dns" },
                        }),
                      search.form === "import" && ZoneImport(h, { props: { id, name, records } }),
                    ),
                  },
                }),
                Front(h, {
                  key: "record",
                  props: { title: edited === null ? null : own.edit, name: "record" },
                  slots: {
                    form: h.div.children(
                      edited !== null &&
                        RecordForm(h, {
                          props: { id, name, kinds: zone.kinds, records, replaced: edited, part: "dns" },
                        }),
                    ),
                  },
                }),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetRecords.layer, ReadHistory.layer]));
