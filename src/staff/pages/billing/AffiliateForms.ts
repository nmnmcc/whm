/** The forms about one affiliate: what they earn, and what is paid out to them. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { AffiliateTerms, Settlement, StaffAffiliateView } from "#domain/Affiliates";
import { AffiliateId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class EditAffiliate extends UiHttpApi.CommandService<EditAffiliate>()("staff/EditAffiliate", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "edit",
}) {}
class SettleAffiliate extends UiHttpApi.CommandService<SettleAffiliate>()("staff/SettleAffiliate", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "settle",
}) {}

const EditForm = Form.about("TermsForm", AffiliateId, {
  input: AffiliateTerms,
  command: EditAffiliate,
  args: (payload, id) => ({ params: { id }, payload }),
});
const SettleForm = Form.about("SettleForm", AffiliateId, {
  // A form holds a record, and so the choice is in one.
  input: Schema.Struct({ settlement: Settlement }),
  command: SettleAffiliate,
  args: ({ settlement }, id) => ({ params: { id }, payload: settlement }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

type Terms = typeof AffiliateTerms.Encoded;
type Settled = { readonly settlement: typeof Settlement.Encoded };

export const AffiliateForms = Html.component({
  name: "AffiliateForms",
  props: Schema.Struct({ affiliate: StaffAffiliateView, form: Schema.Literals(["edit", "settle"]) }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const own = texts.billing.affiliate;
      const { affiliate, form: open } = h.props;
      const { id, payable } = affiliate;
      const back = StaffRoute.Affiliate.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };
      /** Fixed commissions are in the operator's own currency, which stands first. */
      const [ownCurrency] = visit.site.currencies;

      const editing = () =>
        EditForm(h, {
          props: { subject: id, initial: { commission: affiliate.commission, recurring: affiliate.recurring } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const commission = fields.cell("commission");
            const { value } = commission;
            const kind: Form.Cell<typeof value._tag, Terms> = {
              path: "kind",
              value: value._tag,
              set: (tag) =>
                commission.set(
                  tag === "Share" ? { _tag: "Share", rate: noNumber } : { _tag: "Fixed", amount: noNumber },
                ),
            };
            return fields.form(
              h.p(own.editHint),
              fields.select(kind, {
                label: own.kind,
                options: [
                  { value: "Share", label: own.share },
                  { value: "Fixed", label: own.fixed },
                ],
              }),
              value._tag === "Share"
                ? fields.rate(Form.at({ ...commission, value }, "rate"), { label: own.commission })
                : ownCurrency !== undefined &&
                    fields.amount(Form.at({ ...commission, value }, "amount"), ownCurrency, { label: own.commission }),
              fields.checkbox(fields.cell("recurring"), { label: own.recurring }),
              fields.finish(common.save, back),
            );
          },
        });

      const settling = () =>
        SettleForm(h, {
          props: { subject: id, initial: { settlement: { _tag: "Credit" } } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const settlement = fields.cell("settlement");
            const { value } = settlement;
            const kind: Form.Cell<typeof value._tag, Settled> = {
              path: "way",
              value: value._tag,
              set: (tag) =>
                settlement.set(
                  tag === "Credit" ? { _tag: "Credit" } : { _tag: "External", amount: payable.amount, reference: "" },
                ),
            };
            return fields.form(
              fields.select(kind, {
                label: own.way,
                options: [
                  { value: "Credit", label: own.wayCredit(format.money(payable)) },
                  { value: "External", label: own.wayExternal },
                ],
              }),
              value._tag === "External" &&
                h.div.class("stack").children(
                  fields.amount(Form.at({ ...settlement, value }, "amount"), payable.currency, {
                    label: document.amount,
                  }),
                  fields.text(Form.at({ ...settlement, value }, "reference"), {
                    label: document.reference,
                    hint: texts.billing.refunding.externalHint,
                  }),
                ),
              fields.finish(own.settle, back),
            );
          },
        });

      return h.section
        .class("card stack")
        .children(open === "edit" ? h.h2(own.edit) : h.h2(own.settleTitle), open === "edit" ? editing() : settling());
    },
  })
  .pipe(Component.provide([EditAffiliate.layer, SettleAffiliate.layer]));
