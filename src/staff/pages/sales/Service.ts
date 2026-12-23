/** A service: what it is, what state it is in, and what can be done with it here and at its panel. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { keptFactsWith, withGaps } from "#components/CustomFields";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import * as Revealed from "#components/Revealed";
import { Day, Facts } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { FieldKey } from "#domain/CustomFields";
import { ServiceId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import { Suspension } from "#domain/Suspension";
import { isLiveService, isOpenService } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";
import { counted } from "#localization/Counted";

import { commands, queries } from "../../Client.ts";
import { CustomerBar } from "../../CustomerBar.ts";
import { InvoiceLink, OrderLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Panel } from "./Panel.ts";
import { ServiceForms } from "./ServiceForms.ts";
import { ServiceLook } from "./ServiceLook.ts";

export class GetService extends UiHttpApi.QueryService<GetService>()("staff/GetService", {
  ...queries,
  group: "staffServices",
  endpoint: "get",
}) {}
class ShowPassword extends UiHttpApi.CommandService<ShowPassword>()("staff/ShowPassword", {
  ...commands,
  group: "staffServices",
  endpoint: "showPassword",
}) {}
class ShowAnswer extends UiHttpApi.CommandService<ShowAnswer>()("staff/ShowServiceAnswer", {
  ...commands,
  invalidates: () => [],
  group: "staffServices",
  endpoint: "showAnswer",
}) {}
class RemoveService extends UiHttpApi.CommandService<RemoveService>()("staff/RemoveService", {
  ...commands,
  group: "staffServices",
  endpoint: "remove",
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
const FieldPassword = Revealed.make("ServiceFieldPassword", Schema.Struct({ id: ServiceId, key: FieldKey }), {
  command: ShowAnswer,
  needs: "services.passwords",
  args: (params) => ({ params }),
  secretOf: ({ password }) => password,
});
const DismissButton = Action.make("DismissButton", ServiceId, {
  command: DismissCancellation,
  args: (id) => ({ params: { id } }),
});

const RemoveButton = Action.make("RemoveButton", ServiceId, {
  command: RemoveService,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {}, Removed: {} });

const { Service: address, Services: list } = Router.navigable(StaffRoute);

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
      Removed: ($) => $.run(list.replace().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { sales, titles } = texts;
      const own = sales.service;
      const { form } = h.props.route.search;

      return LoadedPage(h, words, h.queries.service, (service) => {
        const { addons, cancellation, customer, domain, id, nextDue, options, order, parent, status } = service;
        const { suspension } = service;
        const product = counted(words, translate(service.product), service.quantity);
        const title = domain === null ? product : sales.named(product, format.host(domain));
        const linked = (label: string, href: string, needs: Permission = "services.change") =>
          Opening(h, { key: href, props: { label, href, needs } });
        const opening = (
          which: "cancel" | "edit" | "fields" | "handover" | "move",
          label: string,
          needs?: Permission,
        ) => linked(label, StaffRoute.Service.href({ params: { id }, search: { form: which } }), needs);

        const dayOf = (day: CalendarDate | null) => (day === null ? null : Day(h, words, day));

        const details = () => [
          h.section.class("stack").children(
            Facts(h, [
              [own.parent, parent === null ? null : ServiceLink(h, words, visit, parent)],
              [sales.price, service.billing?._tag === "Once" ? null : format.money(service.recurring)],
              [own.cycle, vocabulary.cycle[service.cycle]],
              [sales.nextDue, dayOf(nextDue)],
              [
                own.moves,
                service.move === null
                  ? null
                  : h.span
                      .class("row")
                      .children(Day(h, words, service.move.day), InvoiceLink(h, words, visit, service.move.invoice)),
              ],
              [own.completesOn, dayOf(service.completesOn)],
              [own.lastDay, dayOf(service.endsOn)],
              [sales.first, format.money(service.first)],
              [own.subscription, service.subscription],
              [titles.Promotion, service.promotion],
              [own.since, Day(h, words, service.registeredOn)],
              [sales.endedOn, dayOf(service.terminatedOn)],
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
              [own.spareUntil, dayOf(service.spareUntil)],
              [common.payMethods.way, service.gateway === null ? null : moduleName(service.gateway, words.naming)],
              [sales.notes, service.notes === "" ? null : h.span.class("written").children(service.notes)],
            ]),
            h.div.class("row").children(
              opening("edit", common.edit),
              status === "active" &&
                service.productId !== null &&
                linked(sales.change.link, StaffRoute.ServiceChange.href({ params: { id } })),
              isOpenService(status) &&
                parent === null &&
                linked(
                  sales.enter.addon,
                  StaffRoute.NewService.href({ params: { id: customer.id }, search: { parent: id } }),
                ),
              status === "active" && nextDue !== null && cancellation === null && opening("move", own.move),
              isLiveService(status) &&
                parent === null &&
                opening("handover", sales.handover.link, "services.passwords"),
              isLiveService(status) && cancellation === null && opening("cancel", own.cancel),
              visit.sees("Mailings") &&
                linked(texts.customers.customer.write, StaffRoute.Mailings.href({ search: { service: id } })),
              !isOpenService(status) &&
                RemoveButton(h, {
                  props: {
                    subject: id,
                    label: sales.record.remove,
                    look: "bad",
                    doubt: { question: sales.record.question(title), consequence: sales.record.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
            ),
          ),
          Array.isReadonlyArrayNonEmpty(service.actions) &&
            (service.panel !== null || visit.may("services.commands")) &&
            Panel(h, { props: { id, name: title, actions: service.actions, panel: service.panel } }),
          // Only the domains of services that run are looked at.
          status === "active" && domain !== null && visit.site.looksAtDomains && ServiceLook(h, { props: { id } }),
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
          Array.isReadonlyArrayNonEmpty(service.fields) &&
            h.section.class("stack").children(
              h.h2(titles.CustomFields),
              Facts(
                h,
                withGaps(
                  words,
                  keptFactsWith(words, service.fields, ({ key }) =>
                    FieldPassword(h, {
                      props: { id: { id, key }, label: own.showPassword, hint: sales.shownHint },
                    }),
                  ),
                ),
              ),
              h.div.class("row").children(opening("fields", common.edit)),
            ),
          Array.isReadonlyArrayNonEmpty(addons) &&
            h.section.class("stack").children(
              h.h2(titles.Addons),
              Table(h, words, {
                rows: addons,
                key: (addon) => addon.id,
                empty: { add: null },
                columns: [
                  {
                    name: titles.Service,
                    cell: (addon) => ServiceLink(h, words, visit, { ...addon, domain: null }),
                  },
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
              CustomerBar(h, customer),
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
  .pipe(
    Component.provide([
      GetService.layer,
      ShowPassword.layer,
      ShowAnswer.layer,
      DismissCancellation.layer,
      RemoveService.layer,
    ]),
  );
