/** The record of a service beside what its panel has. What is changed here changes nothing at the panel. */
import { Array, Equal, Option, pipe, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { Billing, ServiceEdit } from "#domain/Services";
import { isLiveService, ServiceStatus } from "#domain/Vocabulary";

import { commands, outside } from "../../Client.ts";
import { ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Trouble } from "../setup/ServerConnection.ts";
import { GetService } from "./GetService.ts";
import { RecordTable } from "./RecordTable.ts";
import { ListPlaces, ServiceFields } from "./ServiceFields.ts";

class GetAccount extends UiHttpApi.QueryService<GetAccount>()("staff/GetServiceAccount", {
  ...outside,
  group: "staffServices",
  endpoint: "account",
}) {}
class ChangeRecord extends UiHttpApi.CommandService<ChangeRecord>()("staff/EditService", {
  ...commands,
  group: "staffServices",
  endpoint: "edit",
}) {}

const EditForm = Form.about("EditForm", Schema.Struct({ id: ServiceId, billing: Billing }), {
  input: ServiceEdit,
  command: ChangeRecord,
  // Billing begins anew from the day that is sent, so it is left out if nobody has touched it.
  args: ({ billing, ...values }, { billing: known, id }) => ({
    params: { id },
    payload: billing === undefined || Equal.equals(billing, known) ? values : { ...values, billing },
  }),
});
const filled = Form.filled(ServiceEdit);

/** Asks the panel once more, such as after somebody has put something right there. */
const AskAgain = Command.make("AskPanelAgain", { args: { id: ServiceId } }, ({ id }) =>
  GetAccount.invalidate({ params: { id } }),
);

const Message = UiSchema.TaggedEnum({ Saved: {}, AskedAgain: {} });

const { Service: address } = Router.navigable(StaffRoute);

export const EditService = Html.component({
  name: "EditService",
  props: Schema.Struct({ route: StaffRoute.subset(["EditService"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    service: { query: GetService, args: ({ props: { route } }) => ({ params: route.params }) },
    places: { query: ListPlaces, args: () => ({}) },
    account: { query: GetAccount, args: ({ props: { route } }) => ({ params: route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      AskedAgain: ($) => $.run(AskAgain.make($.props.route.params).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const {
        format,
        messages: { vocabulary },
      } = words;
      const { frame, sales, titles } = texts;
      const { records, service: own } = sales;
      const found = AsyncResult.all({ service: h.queries.service, places: h.queries.places });
      return LoadedPage(h, words, found, ({ places, service }) => {
        const { billing, first, id, server, status } = service;
        // One that is not set up yet, or not there any more, has no account that it could be compared with.
        const said = isLiveService(status) ? Option.getOrNull(AsyncResult.value(h.queries.account)) : null;
        const account = said?._tag === "Found" ? said : null;
        const isListed = said !== null && said._tag !== "Unlisted";

        const form = EditForm(h, {
          key: id,
          props: { subject: { id, billing }, initial: filled({ ...service, firstAmount: first.amount }) },
          onEmit: { Sent: () => Message.Saved() },
          view: (within) => {
            const fields = Fields.of(h, words, within);
            const { set, value } = within.whole;
            const shared = ServiceFields(
              words,
              texts,
              fields,
              { path: "", value, set: (next) => set({ ...value, ...next }) },
              {
                places,
                currency: first.currency,
                isAddon: service.parent !== null,
                mayLink: visit.may("services.passwords"),
                stored: service,
              },
            );
            const cells = {
              status: fields.cell("status"),
              domain: fields.cell("domain"),
              server: fields.cell("serverId"),
              username: fields.cell("username"),
              ip: fields.cell("ip"),
              exempt: fields.cell("overdueExempt"),
            };
            /** What the panel says that the record can say too. */
            const beside = <A extends string | null, There extends A & string>(
              cell: Form.Cell<A, typeof value>,
              there: There | null | undefined,
              text: (there: There) => string = String,
              isSame = cell.value === there,
            ) =>
              Predicate.isNullish(there) || there === ""
                ? {}
                : { there: text(there), isSame, adopting: fields.changes(records.adopt, cell.set(there)) };
            const { item } = shared;
            const plan =
              account === null || account.plan === ""
                ? {}
                : {
                    there: account.plan,
                    isSame: item.value._tag === "Product" && item.value.productId === account.product?.id,
                    // A plan that no product has cannot be on record.
                    adopting:
                      account.product !== null &&
                      fields.changes(records.adopt, item.set({ _tag: "Product", productId: account.product.id })),
                  };
            return fields.sections(
              Part(
                h,
                {
                  title: own.account,
                  more: isListed && Button(h, { label: records.again, look: "text", onPress: Message.AskedAgain() }),
                },
                said?._tag === "Missing" && h.p.class("notice notice-bad").children(records.missing),
                said?._tag === "Unanswered" &&
                  Trouble(h, texts, server === null ? "" : format.host(server.hostname), said.trouble),
                RecordTable(
                  h,
                  words,
                  texts,
                  titles.Server,
                  { name: titles.Product, field: h.div.class("stack").children(...shared.what), ...plan },
                  shared.domain !== false && {
                    name: titles.Domain,
                    field: shared.domain,
                    ...beside(cells.domain, account?.domain, format.host),
                  },
                  shared.server !== false && {
                    name: titles.Server,
                    field: shared.server,
                    ...beside(cells.server, account === null ? null : service.serverId, (there) =>
                      pipe(
                        Array.findFirst(places.servers, (one) => one.id === there),
                        Option.match({ onNone: () => "", onSome: ({ name }) => name }),
                      ),
                    ),
                  },
                  shared.username !== false && {
                    name: sales.username,
                    field: shared.username,
                    ...beside(cells.username, account?.username),
                  },
                  shared.ip !== false && {
                    name: sales.ip,
                    field: shared.ip,
                    ...beside(
                      cells.ip,
                      account?.ip,
                      String,
                      cells.ip.value === account?.ip || (cells.ip.value === "" && account?.isServerIp === true),
                    ),
                  },
                  shared.password !== false && { name: own.storedPassword, field: shared.password },
                  {
                    name: sales.state,
                    field: fields.select(cells.status, {
                      label: sales.state,
                      options: Array.map(
                        // Only what is paid again and again can be paid in full one day.
                        Array.filter(
                          ServiceStatus.literals,
                          (each) => each !== "completed" || fields.cell("billing").value?._tag === "Recurring",
                        ),
                        (each) => ({ value: each, label: vocabulary.serviceStatus[each] }),
                      ),
                    }),
                    ...beside(cells.status, account?.status, (there) => vocabulary.serviceStatus[there]),
                  },
                ),
              ),
              h.div
                .class("columns columns-l parts")
                .children(
                  Part(
                    h,
                    { title: frame.areas.billing },
                    h.div
                      .class("columns columns-s")
                      .children(shared.cycle, shared.price, shared.quantity, shared.nextDue, shared.first, shared.way),
                    shared.subscription,
                  ),
                  Part(
                    h,
                    { title: own.groups.terms },
                    h.div.class("columns columns-s").children(shared.endsOn, shared.completesOn),
                    fields.checkbox(
                      { ...cells.exempt, value: !cells.exempt.value, set: (suspends) => cells.exempt.set(!suspends) },
                      { label: own.suspendsByItself },
                    ),
                    !cells.exempt.value && shared.spareUntil,
                    shared.notes,
                  ),
                ),
              fields.save(),
            );
          },
        });

        return Page(h, {
          props: { title: titles.EditService },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: ServiceBadge(h, words, status),
                about: ServiceLink(h, words, visit, service),
              }),
              h.p.class("notice").children(own.editHint),
              form,
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetService.layer, ListPlaces.layer, GetAccount.layer, ChangeRecord.layer]));
