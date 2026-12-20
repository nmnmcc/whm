/** What a customer keeps, to be invoiced before its time. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { RenewalChoice } from "#domain/Renewals";
import type { HostName } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListRenewals extends UiHttpApi.QueryService<ListRenewals>()("staff/ListRenewals", {
  ...queries,
  group: "staffBilling",
  endpoint: "renewals",
}) {}
class InvoiceAhead extends UiHttpApi.CommandService<InvoiceAhead>()("staff/InvoiceAhead", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceAhead",
}) {}
class InvoiceDue extends UiHttpApi.CommandService<InvoiceDue>()("staff/InvoiceDue", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceDue",
}) {}

const AheadForm = Form.about("InvoiceAheadForm", CustomerId, {
  input: RenewalChoice,
  command: InvoiceAhead,
  args: (payload, id) => ({ params: { id }, payload }),
});
const DueButton = Action.make("InvoiceDueButton", CustomerId, {
  command: InvoiceDue,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Invoiced: {} });

const { Invoices: address } = Router.navigable(StaffRoute);

export const Renewals = Html.component({
  name: "Renewals",
  props: Schema.Struct({ route: StaffRoute.subset(["Renewals"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { upcoming: { query: ListRenewals, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Invoiced: ($) => $.run(address.push({ search: { customerId: $.props.route.params.id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, translate } = words;
      const { billing, sales, titles } = texts;
      const own = billing.ahead;
      const { id } = h.props.route.params;

      return LoadedPage(h, words, h.queries.upcoming, ({ addons, billables, domains, services }) => {
        const all = [...services, ...addons, ...domains];
        const isFree = ({ isOwed }: (typeof all)[number]) => !isOwed;
        const label = (what: string, domain: HostName | null, { begins, price }: (typeof all)[number]) =>
          own.next(
            domain === null ? what : sales.named(what, format.host(domain)),
            format.money(price),
            format.day(begins),
          );
        return Page(h, {
          props: { title: titles.Renewals },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              Array.some(all, isFree) || Array.isReadonlyArrayNonEmpty(billables)
                ? AheadForm(h, {
                    props: { subject: id, initial: { services: [], addons: [], domains: [], billables: [] } },
                    onEmit: { Sent: () => Message.Invoiced() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const offered = {
                        services: Array.map(Array.filter(services, isFree), (service) => ({
                          value: service.id,
                          label: label(translate(service.product), service.domain, service),
                        })),
                        addons: Array.map(Array.filter(addons, isFree), (addon) => ({
                          value: addon.id,
                          label: label(translate(addon.name), addon.domain, addon),
                        })),
                        domains: Array.map(Array.filter(domains, isFree), (domain) => ({
                          value: domain.id,
                          label: label(format.host(domain.name), null, domain),
                        })),
                      };
                      return fields.form(
                        h.p(own.hint),
                        offered.services.length > 0 &&
                          fields.checks(fields.cell("services"), { label: titles.Services, options: offered.services }),
                        offered.addons.length > 0 &&
                          fields.checks(fields.cell("addons"), { label: titles.Addons, options: offered.addons }),
                        offered.domains.length > 0 &&
                          fields.checks(fields.cell("domains"), { label: titles.Domains, options: offered.domains }),
                        billables.length > 0 &&
                          fields.checks(fields.cell("billables"), {
                            label: titles.Billables,
                            options: Array.map(billables, ({ cost, description, id: value }) => ({
                              value,
                              label: own.other(description, format.money(cost)),
                            })),
                          }),
                        !Array.every(all, isFree) && h.p.class("faint").children(own.owed),
                        fields.finish(own.submit, StaffRoute.Customer.href({ params: { id } })),
                      );
                    },
                  })
                : h.p(own.none),
              h.h2(own.due),
              h.p(own.dueHint),
              DueButton(h, {
                props: { subject: id, label: own.due },
                onEmit: { Done: () => Message.Invoiced() },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ListRenewals.layer, InvoiceAhead.layer, InvoiceDue.layer]));
