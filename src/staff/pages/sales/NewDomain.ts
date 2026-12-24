/** A domain that a customer has already, as staff enter it. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { registrantOf } from "#components/Registrant";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { NewDomain as Input } from "#domain/Domains";
import { CustomerId, DomainId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
import type { Assortment } from "#domain/Selling";
import { HostName } from "#domain/Text";

import { commands } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetAssortment } from "./Assortment.ts";
import { DomainFields } from "./DomainFields.ts";
import { RecordGroups } from "./RecordGroups.ts";

class EnterDomain extends UiHttpApi.CommandService<EnterDomain>()("staff/EnterDomain", {
  ...commands,
  group: "selling",
  endpoint: "enterDomain",
}) {}

const EnterForm = Form.about("EnterDomainForm", CustomerId, {
  input: Input,
  command: EnterDomain,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Entered: { id: DomainId } });

const { Domain: address } = Router.navigable(StaffRoute);

export const NewDomain = Html.component({
  name: "NewDomain",
  props: Schema.Struct({ route: StaffRoute.subset(["NewDomain"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { assortment: { query: GetAssortment, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Entered: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { sales, titles } = texts;
      const own = sales.enter;
      const { id } = h.props.route.params;

      const entering = ({ contact, currency }: Assortment) =>
        EnterForm(h, {
          props: {
            subject: id,
            initial: {
              name: "",
              status: "active",
              registrar: null,
              registeredOn: words.today,
              expiresOn: null,
              nextDue: "",
              years: 1,
              agreed: noNumber,
              firstAmount: 0,
              isInvoiced: false,
              gateway: null,
              language: null,
              agreedExtras: [],
              nameservers: [],
              notes: "",
              registrant: registrantOf(contact, visit.reading.region),
            },
          },
          onEmit: { Sent: ({ result }) => Message.Entered({ id: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            const shared = DomainFields(
              h,
              words,
              texts,
              fields,
              { path: "", value, set: (next) => set({ ...value, ...next }) },
              { name: Option.getOrNull(Schema.decodeOption(HostName)(value.name)), currency, premium: null },
            );
            return fields.sheet(
              ...RecordGroups(
                fields,
                { ...own.groups, where: own.groups.managed },
                {
                  what: [fields.text(fields.cell("name"), { label: titles.Domain }), shared.status, shared.language],
                  where: [
                    shared.registrar,
                    fields.lines(fields.cell("nameservers"), {
                      label: sales.domain.nameservers,
                      hint: sales.domain.nameserversHint,
                      rows: 4,
                    }),
                  ],
                  money: [
                    shared.years,
                    ...shared.money,
                    fields.amount(fields.cell("firstAmount"), currency, { label: sales.first }),
                    fields.checkbox(fields.cell("isInvoiced"), { label: own.isInvoiced, hint: own.isInvoicedHint }),
                  ],
                  dates: [
                    fields.day(fields.cell("registeredOn"), { label: own.registeredOn }),
                    shared.expiresOn,
                    shared.nextDue,
                  ],
                },
              ),
              shared.registrant,
              shared.notes,
              fields.submit(words.messages.common.save),
            );
          },
        });

      return ChosenCustomer(h, {
        props: { chosen: id },
        view: ({ card }) =>
          LoadedPage(
            h,
            words,
            AsyncResult.all({ customer: card, assortment: h.queries.assortment }),
            ({ assortment, customer }) =>
              Page(h, {
                props: { title: titles.NewDomain },
                view: (page) =>
                  h.section
                    .class("stack")
                    .children(
                      page.title(h.h1),
                      Facts(h, [[titles.Customer, CustomerLink(h, words, visit, customer)]]),
                      entering(assortment),
                    ),
              }),
          ),
      });
    },
  })
  .pipe(Component.provide([customerQueries, GetAssortment.layer, EnterDomain.layer]));
