/** A service: what it is, what state it is in, and what can be done with it here and at its panel. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { keptFactsWith, withGaps } from "#components/CustomFields";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Around } from "#components/Place";
import { Detail, Figures, Part } from "#components/Record";
import * as Revealed from "#components/Revealed";
import { Day, Facts, Status } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { FieldKey } from "#domain/CustomFields";
import { ServiceId } from "#domain/Ids";
import { Suspension } from "#domain/Suspension";
import { isLiveService, isOpenService } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";
import { counted } from "#localization/Counted";

import { commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { leaving } from "../../Going.ts";
import { CustomerLink, InvoiceLink, OrderLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
import { TroubleText } from "../logs/TroubleText.ts";
import { AtServer, Attempts, ByHandButton, FailedFigures } from "./FailedSetup.ts";
import { Metering } from "./Metering.ts";
import { Panel } from "./Panel.ts";
import { Recurring } from "./Recurring.ts";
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

const Deeds = More.make("ServiceDeeds", ServiceId, {
  ...watching((id: ServiceId) => ({ _tag: "Service", id })),
  remove: More.doing({ command: RemoveService, args: (id: ServiceId) => ({ params: { id } }) }),
});

const Message = UiSchema.TaggedEnum({ Finished: {}, Removed: {} });

const { Service: address, Services: list } = Router.navigable(StaffRoute);

export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ route: StaffRoute.subset(["Service"]) }),
  model: Schema.Null,
  message: Message,
  reads: { around: Around, words: Words, texts: Texts, visit: Visit },
  queries: {
    service: { query: GetService, args: ({ props: { route } }) => ({ params: route.params }) },
    watched: { query: ListWatched, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Removed: ($) => $.run(leaving($.reads.around, list())),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { frame, sales, titles } = texts;
      const own = sales.service;
      const { form = null } = h.props.route.search;
      // How much of it is used has forms of its own.
      const isAboutUse = form === "reading" || form === "limit";

      return LoadedPage(h, words, h.queries.service, (service) => {
        const { addons, cancellation, customer, domain, failedSetup, id, nextDue, options, order, parent, status } =
          service;
        const { suspension } = service;
        const product = counted(words, translate(service.product), service.quantity);
        const title = domain === null ? product : sales.named(product, format.host(domain));
        const asking = (
          which: "cancel" | "edit" | "fields" | "handover" | "move",
          entry: Pick<More.Entry, "icon" | "isBad" | "label">,
        ) => ({ ...entry, href: StaffRoute.Service.href({ params: { id }, search: { form: which } }) });
        const mayChange = visit.may("services.change");
        const entries: ReadonlyArray<More.Entry | false> = [
          mayChange && asking("edit", { label: common.edit, icon: "edit" }),
          mayChange &&
            status === "active" &&
            service.productId !== null && {
              label: sales.change.link,
              icon: "switch",
              href: StaffRoute.ServiceChange.href({ params: { id } }),
            },
          mayChange &&
            isOpenService(status) &&
            parent === null && {
              label: titles.NewAddon,
              icon: "add",
              href: StaffRoute.NewService.href({ params: { id: customer.id }, search: { parent: id } }),
            },
          mayChange &&
            status === "active" &&
            nextDue !== null &&
            cancellation === null &&
            asking("move", { label: own.move, icon: "schedule" }),
          visit.may("services.passwords") &&
            isLiveService(status) &&
            parent === null &&
            asking("handover", { label: sales.handover.link, icon: "team" }),
          visit.sees("Mailings") && {
            label: texts.customers.customer.write,
            icon: "mail",
            href: StaffRoute.Mailings.href({ search: { service: id } }),
          },
          {
            label: titles.NewTodo,
            icon: "check",
            href: StaffRoute.Todos.href({ search: { edit: "new", of: "Service", about: id } }),
          },
          watchEntryOf(texts, h.queries.watched, id),
          mayChange &&
            isLiveService(status) &&
            cancellation === null &&
            asking("cancel", { label: own.cancel, icon: "close", isBad: true }),
          !isOpenService(status) && {
            name: "remove",
            label: sales.record.remove,
            icon: "delete",
            isBad: true,
            doubt: { question: sales.record.question(title), consequence: sales.record.consequence },
          },
        ];

        const dayOf = (day: CalendarDate | null) => (day === null ? null : Day(h, words, day));

        const account = [
          [titles.Server, service.server === null ? null : format.host(service.server.hostname)],
          [sales.ip, service.ip],
          [sales.username, service.username === "" ? null : h.code(service.username)],
          [
            own.storedPassword,
            service.hasPassword ? StoredPassword(h, { props: { id, label: own.showPassword } }) : null,
          ],
        ] as const;
        const hasAccount = Array.some(account, ([, value]) => value !== null && value !== "");

        const figures = Figures(h, [
          [titles.Customer, CustomerLink(h, words, visit, customer)],
          [sales.nextDue, dayOf(nextDue)],
          [common.payMethods.way, service.gateway === null ? null : moduleName(service.gateway, words.naming)],
          [
            sales.price,
            service.billing?._tag === "Once"
              ? null
              : Recurring(h, words, service.recurring, vocabulary.cycle[service.cycle]),
          ],
          [
            sales.priceChange.next,
            service.planned === null
              ? null
              : common.priceFrom(format.money(service.planned.price), format.day(service.planned.from)),
          ],
        ]);
        // Another try has a form of its own.
        const actions =
          failedSetup === null ? service.actions : Array.filter(service.actions, (action) => action !== "create");

        return Page(h, {
          props: { title },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state:
                    failedSetup === null
                      ? ServiceBadge(h, words, status)
                      : Status(h, "bad", sales.services.states.failed),
                  actions: [
                    failedSetup !== null &&
                      ByHandButton(h, {
                        props: {
                          subject: id,
                          label: own.failed.byHand,
                          doubt: {
                            question: own.failed.byHandQuestion(title),
                            consequence: own.failed.byHandConsequence,
                          },
                        },
                      }),
                    Deeds(h, { props: { subject: id, entries, shown: 2 }, onEmit: { Done: () => Message.Removed() } }),
                  ],
                  notices: [
                    failedSetup !== null &&
                      h.div.class("notice notice-bad").children(TroubleText(h, { texts, words }, failedSetup.trouble)),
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
                  ],
                  figures: failedSetup === null ? figures : FailedFigures(h, h.reads, service, failedSetup),
                  timeline:
                    failedSetup === null
                      ? Timeline(h, words, isOpenService(status) ? vocabulary.serviceStatus[status] : null, [
                          [own.since, service.registeredOn],
                          [own.moves, service.move?.day ?? null],
                          [sales.nextDue, nextDue],
                          [own.lastDay, service.endsOn],
                          [own.completesOn, service.completesOn],
                          [sales.endedOn, service.terminatedOn],
                        ])
                      : null,
                  aside: [
                    failedSetup !== null &&
                      service.serverId !== null &&
                      AtServer(h, { props: { id: service.serverId } }),
                    Part(
                      h,
                      { title: frame.areas.billing },
                      Facts(h, [
                        [sales.first, format.money(service.first)],
                        [own.moves, service.move === null ? null : InvoiceLink(h, words, visit, service.move.invoice)],
                        [own.subscription, service.subscription],
                        [titles.Promotion, service.promotion],
                        [own.overdueExempt, service.overdueExempt ? common.yes : null],
                        [own.spareUntil, dayOf(service.spareUntil)],
                      ]),
                    ),
                    (parent !== null || order !== null) &&
                      Part(
                        h,
                        { title: frame.related },
                        Facts(h, [
                          [own.parent, parent === null ? null : ServiceLink(h, words, visit, parent)],
                          [titles.Order, order === null ? null : OrderLink(h, visit, order)],
                        ]),
                      ),
                    CustomerBeside(h, { props: { customer } }),
                    service.notes !== "" &&
                      Part(h, { title: sales.notes }, h.p.class("written").children(service.notes)),
                  ],
                },
                failedSetup !== null && Attempts(h, { props: { service } }),
                failedSetup === null && hasAccount && Part(h, { title: own.account }, Facts(h, account)),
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
                Array.isReadonlyArrayNonEmpty(actions) &&
                  (service.panel !== null || visit.may("services.commands")) &&
                  Panel(h, { props: { id, name: title, actions, panel: service.panel } }),
                service.productId !== null && Metering(h, { props: { service, form: isAboutUse ? form : null } }),
                // Only the domains of services that run are looked at.
                status === "active" &&
                  domain !== null &&
                  visit.site.looksAtDomains &&
                  ServiceLook(h, { props: { id } }),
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
                    h.div
                      .class("row-apart")
                      .children(
                        h.h2(titles.CustomFields),
                        mayChange &&
                          h.a
                            .attr("href", StaffRoute.Service.href({ params: { id }, search: { form: "fields" } }))
                            .children(common.edit),
                      ),
                    Facts(
                      h,
                      withGaps(
                        words,
                        keptFactsWith(words, service.fields, ({ key }) =>
                          FieldPassword(h, {
                            props: { id: { id, key }, label: own.showPassword },
                          }),
                        ),
                      ),
                    ),
                  ),
              ),
              ServiceForms(h, {
                props: { service, form: isAboutUse ? null : form },
                onEmit: { Finished: () => Message.Finished() },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetService.layer,
      ListWatched.layer,
      WatchRecord.layer,
      ShowPassword.layer,
      ShowAnswer.layer,
      DismissCancellation.layer,
      RemoveService.layer,
    ]),
  );
