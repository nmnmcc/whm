/** What you agree with an affiliate: the code of their link, and what they earn. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { AffiliateChange, NewAffiliate, StaffAffiliateView } from "#domain/Affiliates";
import { AffiliateId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class EditAffiliate extends UiHttpApi.CommandService<EditAffiliate>()("staff/EditAffiliate", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "edit",
}) {}
class EnrolAffiliate extends UiHttpApi.CommandService<EnrolAffiliate>()("staff/EnrolAffiliate", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "enrol",
}) {}

const EditForm = Form.about("TermsForm", AffiliateId, {
  input: AffiliateChange,
  command: EditAffiliate,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EnrolForm = Form.make("EnrolForm", {
  input: NewAffiliate,
  command: EnrolAffiliate,
  args: (payload) => ({ payload }),
});

const Finished = UiSchema.TaggedEnum({ Finished: {} });
const Enrolled = UiSchema.TaggedEnum({ Enrolled: { id: AffiliateId } });

type Whole = typeof AffiliateChange.Encoded;

export const AffiliateTermsForm = Html.component({
  name: "AffiliateTermsForm",
  props: Schema.Struct({ affiliate: StaffAffiliateView }),
  model: Schema.Null,
  message: Finished,
  events: Finished,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Finished.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { affiliate: own, affiliates: labels } = texts.billing;
      const { code, commission, id, isAgreed, recurring } = h.props.affiliate;
      /** Fixed commissions are in the operator's own currency, which stands first. */
      const [ownCurrency] = visit.site.currencies;

      return EditForm(h, {
        props: { subject: id, initial: { code, terms: isAgreed ? { commission, recurring } : null } },
        onEmit: { Sent: () => Finished.Finished() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const terms = fields.cell("terms");
          const { path, set, value } = terms;
          const agreed = value === null ? null : { path, set, value };
          const kindOf = value === null ? "usual" : value.commission._tag;
          const kind: Form.Cell<typeof kindOf, Whole> = {
            path: "kind",
            value: kindOf,
            set: (tag) =>
              set(
                tag === "usual"
                  ? null
                  : {
                      commission:
                        tag === "Share" ? { _tag: "Share", rate: noNumber } : { _tag: "Fixed", amount: noNumber },
                      recurring: value?.recurring ?? false,
                    },
              ),
          };
          const commissionOf = (cell: NonNullable<typeof agreed>) => {
            const earned = Form.at(cell, "commission");
            const { value: charge } = earned;
            return charge._tag === "Share"
              ? fields.rate(Form.at({ ...earned, value: charge }, "rate"), { label: own.commission })
              : ownCurrency !== undefined &&
                  fields.amount(Form.at({ ...earned, value: charge }, "amount"), ownCurrency, {
                    label: own.commission,
                  });
          };
          return fields.form(
            fields.text(fields.cell("code"), { label: labels.code }),
            fields.select(kind, {
              label: own.kind,
              hint: own.editHint,
              options: [
                { value: "usual", label: own.usual },
                { value: "Share", label: own.share },
                { value: "Fixed", label: own.fixed },
              ],
            }),
            agreed !== null && commissionOf(agreed),
            agreed !== null && fields.checkbox(Form.at(agreed, "recurring"), { label: own.recurring }),
            fields.finish(common.save, StaffRoute.Affiliate.href({ params: { id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EditAffiliate.layer));

/** Which customer becomes an affiliate. */
export const NewAffiliateForm = Html.component({
  name: "NewAffiliateForm",
  props: Schema.Struct({ back: Schema.String }),
  model: Schema.Null,
  message: Enrolled,
  events: Enrolled,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Enrolled: ($, enrolled) => $.emit(enrolled) },
    view: (h) => {
      const { texts, words } = h.reads;
      return EnrolForm(h, {
        props: { subject: null, initial: { customerId: "" } },
        onEmit: { Sent: ({ result }) => Enrolled.Enrolled({ id: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            CustomerField(h, { texts, words }, form, fields.cell("customerId"), { label: texts.titles.Customer }),
            fields.finish(words.messages.common.add, h.props.back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([customerQueries, EnrolAffiliate.layer]));
