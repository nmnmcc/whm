/** The domains of hosting services as the internet sees them: where their names lead, and the certificates of their websites. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Moment, Pager } from "#components/Show";
import { CertificateBadge, LeadingBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffHosted";

class ListHosted extends UiHttpApi.QueryService<ListHosted>()("staff/ListHosted", {
  ...queries,
  group,
  endpoint: "list",
}) {}

class LookAgain extends UiHttpApi.CommandService<LookAgain>()("staff/LookAgain", {
  ...commands,
  group,
  endpoint: "lookAgain",
}) {}

const LookAgainButton = Action.make("LookAgainButton", Schema.Null, { command: LookAgain, args: () => ({}) });

export const HostedDomains = Html.component({
  name: "HostedDomains",
  props: Schema.Struct({ route: StaffRoute.subset(["HostedDomains"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { hosted: { query: ListHosted, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const own = texts.sales.hosted;
      const { hosted: facts } = words.messages.registry;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.HostedDomains },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              about: own.intro,
              actions: [LookAgainButton(h, { props: { subject: null, label: own.lookAgain, success: own.ordered } })],
            }),
            Filter(
              h,
              FilterChoice({
                label: own.show,
                name: "show",
                value: search.show,
                options: [
                  { value: "astray", label: own.astray },
                  { value: "certificates", label: own.certificates },
                ],
              }),
            ),
            Loaded(h, words, h.queries.hosted, (hosted) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: hosted.entries,
                  key: ({ serviceId }) => serviceId,
                  empty: { text: own.none, add: null },
                  columns: [
                    {
                      name: titles.Service,
                      cell: ({ domain, serviceId }) =>
                        h.a
                          .attr("href", StaffRoute.Service.href({ params: { id: serviceId } }))
                          .children(words.format.host(domain)),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: titles.Server, cell: ({ server }) => server },
                    {
                      name: facts.leads,
                      cell: ({ addresses, leading }) =>
                        h.div.children(
                          LeadingBadge(h, words, leading),
                          ...Array.map(addresses, (address) =>
                            h.div.key(address).class("faint small").children(address),
                          ),
                        ),
                    },
                    {
                      name: facts.certificate,
                      cell: ({ certificate, certificateState }) =>
                        h.div.children(
                          CertificateBadge(h, words, certificateState),
                          h.div
                            .class("faint small")
                            .children(
                              certificate._tag === "Shown"
                                ? certificate.issuer
                                : words.messages.vocabulary.unread[certificate.reason],
                            ),
                        ),
                    },
                    { name: facts.checkedAt, cell: ({ checkedAt }) => Moment(h, words, checkedAt) },
                  ],
                }),
                Pager(
                  h,
                  words,
                  search.before,
                  nextOf({ ...hosted, entries: Array.map(hosted.entries, ({ serviceId }) => ({ id: serviceId })) }),
                  (more) => StaffRoute.HostedDomains.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListHosted.layer, LookAgain.layer]));
