/** The form that accepts an order as staff say: when each thing in it is set up, where, and with which account. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Figures } from "#components/Record";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { Acceptance, Awaited, paymentOf, StaffOrderView } from "#domain/Orders";
import { moduleName, paymentName, registrarChoices } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { serviceTitle } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { mailTo } from "./EndingService.ts";
import { AccountPlaceFields, ListPlaces } from "./ServiceFields.ts";

export class AcceptOrder extends UiHttpApi.CommandService<AcceptOrder>()("staff/AcceptOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "accept",
}) {}

const AcceptForm = Form.about("AcceptForm", OrderId, {
  input: Acceptance,
  command: AcceptOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

/** What the form begins with, which is what happens if somebody accepts the order without it. */
const usual = ({ waiting }: StaffOrderView) => ({
  services: Array.map(waiting.services, ({ account, id, isWelcomed, server, username, waitsFor }) => ({
    id,
    waitsFor,
    isWelcomed,
    serverId: server?.id ?? null,
    packageName: account?.packageName ?? null,
    language: account?.language ?? null,
    username,
  })),
  domains: Array.map(waiting.domains, ({ id, registrar, waitsFor }) => ({
    id,
    isOrdered: waitsFor === "acceptance",
    registrar,
  })),
});

/** What waits, by the ID that stands in the form. What does not wait any more has left it. */
const known = <A extends { readonly id: string }>(all: ReadonlyArray<A>, wanted: string) =>
  Option.toArray(Array.findFirst(all, ({ id }) => id === wanted));

/** Whether nothing begins with it, so that it can be taken back. */
const Accepted = { isUndoable: Schema.Boolean };
const Message = UiSchema.TaggedEnum({ Accepted });
const Events = UiSchema.TaggedEnum({ Accepted });

export const Accepting = Html.component({
  name: "Accepting",
  props: Schema.Struct({
    order: StaffOrderView,
    /** Where the order is without the form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: { places: { query: ListPlaces, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Accepted: ($, { isUndoable }) => $.emit(Events.Accepted({ isUndoable })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, naming } = words;
      const { common } = messages;
      const { customers, frame, sales, titles } = texts;
      const { domain, domains, order: own, orders } = sales;
      const { back, order } = h.props;
      const { email, gateway, id, invoice, payment, total, waiting } = order;
      const paidWith =
        payment !== null && payment.paidBy !== null
          ? paymentName(payment.paidBy, naming)
          : gateway === null
            ? null
            : moduleName(gateway, naming);
      const times = (among: ReadonlyArray<Awaited>) =>
        Array.map(among, (value) => ({ value, label: own.awaited[value] }));
      // Nothing waits for a payment that has come, or that nobody asks for.
      const mayAwaitPayment = paymentOf(order) === "unpaid";

      return Loaded(h, words, h.queries.places, (places) =>
        AcceptForm(h, {
          props: { subject: id, success: null, initial: usual(order) },
          onEmit: {
            Sent: ({ values }) =>
              Message.Accepted({
                isUndoable:
                  !Array.some(values.services, ({ waitsFor }) => waitsFor === "acceptance") &&
                  !Array.some(values.domains, Struct.get("isOrdered")),
              }),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const services = Array.flatMap(Form.entriesOf(fields.cell("services")), (cell) =>
              Array.map(known(waiting.services, cell.value.id), (service) => ({ cell, service })),
            );
            const ordered = Array.flatMap(Form.entriesOf(fields.cell("domains")), (cell) =>
              Array.map(known(waiting.domains, cell.value.id), (each) => ({ cell, each })),
            );
            /** Where something begins to be set up once the order is accepted. */
            const begins = Array.dedupe([
              ...Array.flatMap(services, ({ cell, service }) => {
                const { serverId, waitsFor } = cell.value;
                const server = pipe(
                  Array.findFirst(places.servers, (each) => each.id === serverId),
                  Option.getOrElse(() => service.next),
                );
                return waitsFor !== "acceptance" || service.panel === null || server === null ? [] : [server.name];
              }),
              ...Array.flatMap(ordered, ({ cell: { value } }) =>
                value.isOrdered && value.registrar !== null ? [moduleName(value.registrar, naming)] : [],
              ),
            ]);
            const isWritten = Array.some(
              services,
              ({ cell: { value } }) => value.isWelcomed && value.waitsFor !== "staff",
            );
            const effects = [
              ...(Array.isReadonlyArrayEmpty(begins)
                ? []
                : [{ icon: "server", name: own.setUp, end: format.list(begins) } as const]),
              ...(isWritten && email !== null ? [mailTo(words, frame.consequences.mails, [email])] : []),
            ];
            return fields.form(
              Figures(h, [
                [
                  invoice === null ? titles.Invoice : common.about(titles.Invoice, invoice.number ?? ""),
                  orders.payments[paymentOf(order)],
                ],
                [common.payMethods.method, paidWith],
                [messages.document.total, format.money(total)],
              ]),
              h.div.class("form-pairs stack stack-l").children(
                ...Array.map(services, ({ cell, service }) => {
                  const { account, next, panel } = service;
                  const place = AccountPlaceFields(texts, fields, {
                    cell: {
                      path: cell.path,
                      value: cell.value,
                      set: (chosen) => cell.set({ ...cell.value, ...chosen }),
                    },
                    servers: Array.filter(places.servers, ({ module }) => module === panel),
                    account,
                    next: next?.id ?? null,
                    none: next === null ? own.full : own.automatic(next.name),
                  });
                  return fields.group(
                    cell.path,
                    { label: serviceTitle(words, texts, service) },
                    fields.select(Form.at(cell, "waitsFor"), {
                      label: own.setUp,
                      options: times(
                        mayAwaitPayment
                          ? Awaited.literals
                          : Array.filter(Awaited.literals, (value) => value !== "payment"),
                      ),
                    }),
                    panel !== null && place.server,
                    place.packageName,
                    panel !== null && fields.text(Form.at(cell, "username"), { label: sales.username, none: own.made }),
                    panel !== null &&
                      fields.secret(Form.at(cell, "password"), {
                        label: sales.service.storedPassword,
                        none: own.made,
                        isStored: false,
                      }),
                    account !== null &&
                      Array.isReadonlyArrayNonEmpty(account.languages) &&
                      fields.optionalSelect(Form.at(cell, "language"), {
                        label: customers.fields.language,
                        none: Array.contains(account.languages, order.language)
                          ? format.language(order.language)
                          : own.byServer,
                        options: Array.flatMap(account.languages, (value) =>
                          value === order.language ? [] : [{ value, label: format.language(value) }],
                        ),
                      }),
                    fields.checkbox(Form.at(cell, "isWelcomed"), { label: own.welcome }),
                  );
                }),
                ...Array.map(ordered, ({ cell, each }) => {
                  const later = each.waitsFor === "acceptance" ? "staff" : each.waitsFor;
                  const isOrdered = Form.at(cell, "isOrdered");
                  return fields.group(
                    cell.path,
                    { label: format.host(each.name) },
                    fields.select(
                      {
                        path: isOrdered.path,
                        value: isOrdered.value ? "acceptance" : later,
                        set: (time) => isOrdered.set(time === "acceptance"),
                      },
                      { label: domain[each.kind], options: times(["acceptance", later]) },
                    ),
                    fields.optionalSelect(Form.at(cell, "registrar"), {
                      label: domains.registrar,
                      none: domain.byHand,
                      options: registrarChoices(naming),
                    }),
                  );
                }),
              ),
              Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
              fields.finish(orders.deeds.accept, back),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ListPlaces.layer, AcceptOrder.layer]));
