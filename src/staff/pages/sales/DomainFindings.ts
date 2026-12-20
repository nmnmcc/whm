/** Where registrars knew something else of domains than what was recorded, and the decision whether the record follows. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { differencesOf } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerLink, DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { WorkAtRegistrar, WorkButton } from "./Registrar.ts";

class ListFindings extends UiHttpApi.QueryService<ListFindings>()("staff/ListFindings", {
  ...queries,
  group: "staffDomains",
  endpoint: "findings",
}) {}

export const DomainFindings = Html.component({
  name: "DomainFindings",
  props: Schema.Struct({ route: StaffRoute.subset(["DomainFindings"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { findings: { query: ListFindings, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { sales, titles } = texts;
      const { domain, domains, findings: own } = sales;
      const { search } = h.props.route;
      const names = { status: sales.state, expiresOn: domains.expiresOn, nameservers: domain.nameservers };

      return Page(h, {
        props: { title: titles.DomainFindings },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Filter(
              h,
              words,
              StaffRoute.DomainFindings.href(),
              FilterChoice(h, words, {
                label: own.state,
                name: "only",
                value: search.only,
                options: [{ value: "open", label: own.onlyOpen }],
              }),
            ),
            Loaded(h, words, h.queries.findings, (findings) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: findings.entries,
                  key: ({ id }) => id,
                  empty: own.none,
                  columns: [
                    { name: titles.Domain, cell: (finding) => DomainLink(h, words, visit, finding.domain) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    {
                      name: own.difference,
                      cell: (finding) =>
                        h.dl(
                          ...Array.map(differencesOf(finding, words), ({ change, fact }) =>
                            h.div.key(fact).children(h.dt.class("faint small").children(names[fact]), h.dd(change)),
                          ),
                        ),
                    },
                    { name: texts.logs.when, cell: ({ foundAt }) => Moment(h, words, foundAt) },
                    {
                      name: own.state,
                      cell: ({ domain: { id }, isTaken }) =>
                        isTaken
                          ? own.isTaken
                          : WorkButton(h, {
                              key: id,
                              props: {
                                subject: { id, work: "sync" },
                                label: own.take,
                                success: own.taken,
                                look: "plain",
                              },
                            }),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(findings), (more) =>
                  StaffRoute.DomainFindings.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListFindings.layer, WorkAtRegistrar.layer]));
