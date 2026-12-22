/** The forms about one domain: its record, and its name servers. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { Delegation, DomainEdit, StaffDomainView } from "#domain/Domains";
import { Handover } from "#domain/Holdings";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { DomainFields } from "./DomainFields.ts";

class EditDomain extends UiHttpApi.CommandService<EditDomain>()("staff/EditDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "edit",
}) {}
class SetNameservers extends UiHttpApi.CommandService<SetNameservers>()("staff/SetNameservers", {
  ...commands,
  group: "staffDomains",
  endpoint: "setNameservers",
}) {}

class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOverDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "handOver",
}) {}

const Edited = Schema.Struct({ ...DomainEdit.fields, nextDue: CalendarDate });
const filled = Form.filled(Edited);

const EditForm = Form.about("DomainForm", Schema.Struct({ id: DomainId, nextDue: CalendarDate }), {
  input: Edited,
  command: EditDomain,
  // Billing begins anew from the day that is sent, so it is left out if nobody has touched it.
  args: ({ nextDue, ...values }, { id, nextDue: known }) => ({
    params: { id },
    payload: nextDue === known ? values : { ...values, nextDue },
  }),
});

const HandoverForm = Form.about("DomainHandoverForm", DomainId, {
  input: Handover,
  command: HandOver,
  needs: "services.passwords",
  args: (payload, id) => ({ params: { id }, payload }),
});

const NameserversForm = Form.about("NameserversForm", DomainId, {
  input: Schema.Struct({ nameservers: Delegation }),
  command: SetNameservers,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const DomainForms = Html.component({
  name: "DomainForms",
  props: Schema.Struct({ domain: StaffDomainView, form: Schema.Literals(["edit", "handover", "nameservers"]) }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { domain: own, ...sales } = texts.sales;
      const { domain, form: open } = h.props;
      const { id } = domain;
      const back = StaffRoute.Domain.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };

      const editing = () =>
        EditForm(h, {
          props: {
            subject: { id, nextDue: domain.nextDue },
            initial: filled({
              ...domain,
              ...(domain.premium === null ? {} : { premiumRenewal: domain.premium.renewal }),
            }),
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.editHint),
              ...DomainFields(h, words, texts, fields, form.whole, {
                name: domain.name,
                currency: domain.recurring.currency,
                premium: domain.premium,
              }),
              fields.finish(common.save, back),
            );
          },
        });

      const handingOver = () =>
        HandoverForm(h, {
          props: { subject: id, initial: { customerId: "" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(sales.handover.domain),
              CustomerField(h, { texts, words }, form, fields.cell("customerId"), { label: sales.handover.customer }),
              fields.finish(sales.handover.submit, back),
            );
          },
        });

      const leading = () =>
        NameserversForm(h, {
          props: { subject: id, initial: { nameservers: domain.nameservers } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.lines(fields.cell("nameservers"), {
                label: own.nameservers,
                hint: own.nameserversHint,
                rows: 4,
              }),
              fields.finish(common.save, back),
            );
          },
        });

      return h.section.class("card stack").children(
        ...{
          edit: () => [h.h2(own.edit), editing()] as const,
          handover: () => [h.h2(sales.handover.link), handingOver()] as const,
          nameservers: () => [h.h2(own.nameservers), leading()] as const,
        }[open](),
      );
    },
  })
  .pipe(Component.provide([EditDomain.layer, HandOver.layer, SetNameservers.layer, customerQueries]));
