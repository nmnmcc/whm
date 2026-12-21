/** A service: what it is, what state it is in, and what can be done with it here and at its panel. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import * as Revealed from "#components/Revealed";
import { Day, Facts } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { Suspension } from "#domain/Suspension";
import { isLiveService } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink, OrderLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Panel } from "./Panel.ts";
import { ServiceForms } from "./ServiceForms.ts";
import { ServiceLook } from "./ServiceLook.ts";

class GetService extends UiHttpApi.QueryService<GetService>()("staff/GetService", {
  ...queries,
  group: "staffServices",
  endpoint: "get",
}) {}
class ShowPassword extends UiHttpApi.CommandService<ShowPassword>()("staff/ShowPassword", {
  ...commands,
  group: "staffServices",
  endpoint: "showPassword",
}) {}
class DismissCancellation extends UiHttpApi.CommandService<DismissCancellation>()("staff/DismissCancellation", {
  ...commands,
  group: "staffServices",
  endpoint: "dismissCancellation",
}) {}

const StoredPassword = Revealed.make("StoredPassword", ServiceId, {
  command: ShowPassword,
  needs: "services.passwords",
  args: (id) => ({ params: { id } }),
  secretOf: ({ password }) => password,
});
const DismissButton = Action.make("DismissButton", ServiceId, {
  command: DismissCancellation,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Service: address } = Router.navigable(StaffRoute);

export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ route: StaffRoute.subset(["Service"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { service: { query: GetService, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { sales, titles } = texts;
      const own = sales.service;
      const { form } = h.props.route.search;

      return LoadedPage(h, words, h.queries.service, (service) => {
        const { addons, cancellation, customer, domain, id, nextDue, options, order, status, suspension } = service;
        const product = translate(service.product);
        const title = domain === null ? product : sales.named(product, format.host(domain));
        const opening = (which: "cancel" | "edit" | "move", label: string) =>
          Opening(h, {
            key: which,
            props: { label, href: StaffRoute.Service.href({ params: { id }, search: { form: which } }) },
          });

        const details = () => [
          h.section.class("stack").children(
            Facts(h, [
              [titles.Customer, CustomerLink(h, visit, customer)],
              [sales.price, format.money(service.recurring)],
              [own.cycle, vocabulary.cycle[service.cycle]],
              [sales.nextDue, nextDue === null ? null : Day(h, words, nextDue)],
              [
                own.moves,
                service.move === null
                  ? null
                  : h.span
                      .class("row")
                      .children(Day(h, words, service.move.day), InvoiceLink(h, words, visit, service.move.invoice)),
              ],
              [sales.first, format.money(service.first)],
              [titles.Promotion, service.promotion],
              [own.since, Day(h, words, service.registeredOn)],
              [sales.endedOn, service.terminatedOn === null ? null : Day(h, words, service.terminatedOn)],
              [titles.Order, order === null ? null : OrderLink(h, visit, order)],
              [titles.Server, service.server === null ? null : format.host(service.server.hostname)],
              [sales.ip, service.ip],
              [sales.username, service.username === "" ? null : h.code(service.username)],
              [
                own.storedPassword,
                service.hasPassword
                  ? StoredPassword(h, { props: { id, label: own.showPassword, hint: sales.shownHint } })
                  : null,
              ],
              [own.overdueExempt, service.overdueExempt ? common.yes : null],
              [common.payMethods.way, service.gateway === null ? null : moduleName(service.gateway, words.messages)],
              [sales.notes, service.notes === "" ? null : h.span.class("written").children(service.notes)],
            ]),
            h.div.class("row").children(
              opening("edit", common.edit),
              status === "active" && nextDue !== null && cancellation === null && opening("move", own.move),
              isLiveService(status) && cancellation === null && opening("cancel", own.cancel),
              visit.sees("Mailings") &&
                h.a
                  .class("button")
                  .attr("href", StaffRoute.Mailings.href({ search: { service: id } }))
                  .children(texts.customers.customer.write),
            ),
          ),
          Array.isReadonlyArrayNonEmpty(service.actions) &&
            (service.panel !== null || visit.may("services.commands")) &&
            Panel(h, { props: { id, name: title, actions: service.actions, panel: service.panel } }),
          // Only the domains of services that run are looked at.
          status === "active" && domain !== null && ServiceLook(h, { props: { id } }),
          Array.isReadonlyArrayNonEmpty(options) &&
            h.section.class("stack").children(
              h.h2(own.options),
              Facts(
                h,
                Array.map(
                  options,
                  ({ kind, name, quantity, value }) =>
                    [translate(name), kind === "quantity" ? format.number(quantity) : translate(value)] as const,
                ),
              ),
            ),
          Array.isReadonlyArrayNonEmpty(addons) &&
            h.section.class("stack").children(
              h.h2(titles.Addons),
              Table(h, words, {
                rows: addons,
                key: (addon) => addon.id,
                columns: [
                  { name: titles.Addon, cell: ({ name }) => translate(name) },
                  { name: sales.state, cell: (addon) => ServiceBadge(h, words, addon.status) },
                  { name: own.cycle, cell: ({ cycle }) => vocabulary.cycle[cycle] },
                  {
                    name: sales.nextDue,
                    cell: (addon) => (addon.nextDue === null ? null : Day(h, words, addon.nextDue)),
                  },
                  { name: sales.price, isNumber: true, cell: ({ recurring }) => format.money(recurring) },
                ],
              }),
            ),
        ];

        return Page(h, {
          props: { title },
          view: (page) =>
            h.article.class("stack stack-l").children(
              h.div.class("row").children(page.title(h.h1), ServiceBadge(h, words, status)),
              status === "suspended" &&
                suspension !== null &&
                h.p
                  .class("notice notice-warn")
                  .children(own.suspended(Suspension.match(suspension, messages.suspension))),
              cancellation !== null &&
                h.section.class("notice notice-warn stack").children(
                  h.h2(own.requested),
                  h.p(
                    cancellation === "end_of_period" && nextDue !== null
                      ? own.endsOn(format.day(nextDue))
                      : own.endsNow,
                  ),
                  DismissButton(h, {
                    props: {
                      subject: id,
                      label: own.dismiss,
                      doubt: { question: own.dismissQuestion(title), consequence: own.dismissConsequence },
                    },
                  }),
                ),
              ...(form === undefined
                ? details()
                : [
                    ServiceForms(h, {
                      key: form,
                      props: { service, form },
                      onEmit: { Finished: () => Message.Finished() },
                    }),
                  ]),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetService.layer, ShowPassword.layer, DismissCancellation.layer]));
