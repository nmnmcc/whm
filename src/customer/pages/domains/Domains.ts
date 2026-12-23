/** The domains of the customer, of which some are ticked to do the same with each. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Checkbox } from "@nmnmcc/material/Checkbox";
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Together } from "#components/domain/Together";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { ManyDomains, RenewalChoice } from "#domain/Domains";
import { HostName } from "#domain/Text";
import { DomainStatus, isLiveDomain } from "#domain/Vocabulary";

import { Basket, Change, changing } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListDomains extends UiHttpApi.QueryService<ListDomains>()("customer/ListDomains", {
  ...queries,
  group: "domains",
  endpoint: "list",
}) {}

class RenewMany extends UiHttpApi.CommandService<RenewMany>()("customer/RenewMany", {
  ...commands,
  group: "domains",
  endpoint: "renewMany",
}) {}

/** Which domains are ticked. Sending it puts those that can be renewed into the cart. */
const TickForm = Form.about("TickedDomains", Schema.Null, {
  input: Schema.Struct({ ids: ManyDomains }),
  command: RenewMany,
  args: (payload) => ({ payload }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Took: { choices: Schema.Array(RenewalChoice) } });

/** Nobody is asked to look for what they were suspected of. */
const sought = Array.filter(DomainStatus.literals, (status) => status !== "fraud");

export const Domains = Html.component({
  name: "Domains",
  props: Schema.Struct({ route: CustomerRoute.subset(["Domains"]) }),
  /** The ticked domains that could not be put into the cart. */
  model: Schema.Struct({ unrenewable: Schema.Array(HostName) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: { domains: { query: ListDomains, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => ({ unrenewable: [] }),
    update: {
      Took: ($, { choices }) =>
        $.set({ unrenewable: Array.flatMap(choices, ({ name, years }) => (years === null ? [name] : [])) }).send(
          Basket,
          changing(
            Change.Added({
              items: [],
              domains: [],
              renewals: Array.flatMap(choices, ({ id: domainId, name, years }) =>
                years === null ? [] : [{ domainId, name, years }],
              ),
            }),
          ),
        ),
    },
    view: (h, { unrenewable }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, vocabulary } = words.messages;
      const { list: own, years: yearsOf } = texts.domains;
      const { before, ...search } = h.props.route.search;
      const mayOrder = visit.session !== null && mayAccess(visit.session, "orders");
      const find = { label: own.find, icon: "search", href: CustomerRoute.DomainSearch.href() };
      return Page(h, {
        props: { title: texts.titles.Domains },
        view: (page) =>
          h.section.class("stack").children(
            h.div.class("row-apart").children(
              page.title(h.h1),
              mayOrder &&
                h.div.class("row").children(
                  LinkButton(h, {
                    label: texts.titles.Renewals,
                    icon: "autorenew",
                    color: "outlined",
                    href: CustomerRoute.Renewals.href(),
                  }),
                  LinkButton(h, { ...find, color: "tonal" }),
                ),
            ),
            Filter(
              h,
              FilterText({ label: common.search, name: "search", value: search.search }),
              FilterChoice({
                label: own.status,
                name: "status",
                value: search.status,
                options: Array.map(sought, (value) => ({
                  value,
                  label: vocabulary.domainStatus[value],
                })),
              }),
            ),
            Loaded(h, words, h.queries.domains, (domains) =>
              TickForm(h, {
                props: { subject: null, initial: { ids: [] }, success: own.renewed },
                onEmit: { Sent: ({ result }) => Message.Took({ choices: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const ticked = fields.cell("ids");
                  const shown = Array.map(domains.entries, Struct.get("id"));
                  const chosen = Array.filter(domains.entries, ({ id }) => Array.contains(ticked.value, id));
                  return h.div.class("stack").children(
                    form.root(h.form.class("stack")).children(
                      Table(h, words, {
                        rows: domains.entries,
                        key: ({ id }) => id,
                        empty:
                          search.search === undefined && search.status === undefined
                            ? { text: own.empty, add: mayOrder ? find : null }
                            : { text: common.notFound, add: null },
                        columns: [
                          {
                            name: null,
                            cell: ({ id, name }) =>
                              form.control(h, `ids.${id}`, (within, tell) =>
                                Checkbox(within, {
                                  ariaLabel: format.host(name),
                                  checked: Array.contains(ticked.value, id),
                                  onToggle: (isTicked) =>
                                    tell(
                                      ticked.set(
                                        isTicked
                                          ? [...ticked.value, id]
                                          : Array.filter(ticked.value, (other) => other !== id),
                                      ),
                                    ),
                                }),
                              ),
                          },
                          {
                            name: own.domain,
                            cell: ({ id, name }) =>
                              h.a
                                .attr("href", CustomerRoute.Domain.href({ params: { id } }))
                                .children(format.host(name)),
                          },
                          { name: own.status, cell: ({ status }) => DomainBadge(h, words, status) },
                          {
                            name: own.expires,
                            needsName: true,
                            cell: ({ expiresOn }) => (expiresOn === null ? null : Day(h, words, expiresOn)),
                          },
                          {
                            name: own.renewal,
                            cell: ({ autoRenew, status }) =>
                              isLiveDomain(status) ? (autoRenew ? own.automatic : own.ends) : null,
                          },
                          {
                            name: own.price,
                            cell: ({ recurring, years }) =>
                              h.div(
                                h.div(format.money(recurring)),
                                h.div.class("small faint").children(yearsOf(format.count(years))),
                              ),
                            isNumber: true,
                          },
                        ],
                      }),
                      shown.length > 1 &&
                        fields.checkbox(
                          {
                            path: "ids.all",
                            value: Array.every(shown, (id) => Array.contains(ticked.value, id)),
                            set: (all) =>
                              ticked.set(
                                all ? Array.union(ticked.value, shown) : Array.difference(ticked.value, shown),
                              ),
                          },
                          { label: own.all },
                        ),
                      mayOrder && chosen.length > 0 && fields.submit(own.renew),
                      unrenewable.length > 0 &&
                        h.p
                          .attr("role", "status")
                          .children(own.unrenewable(format.list(Array.map(unrenewable, format.host)))),
                    ),
                    Pager(h, words, before, nextOf(domains), (more) =>
                      CustomerRoute.Domains.href({ search: { ...search, ...more } }),
                    ),
                    chosen.length > 0 && Together(h, { props: { domains: chosen } }),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDomains.layer, RenewMany.layer]));
