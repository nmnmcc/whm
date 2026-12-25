/** What you agree with an affiliate: the code of their link, and what they earn. */
import { Predicate, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { AffiliateChange, NewAffiliate, StaffAffiliateView } from "#domain/Affiliates";
import { AffiliateId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { CommissionFields, type Earned } from "../../CommissionFields.ts";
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
      const { affiliates: labels } = texts.billing;
      const { code, commission, id, isAgreed, recurring } = h.props.affiliate;
      const [ownCurrency] = visit.site.currencies;

      return EditForm(h, {
        props: { subject: id, initial: { code, terms: isAgreed ? { commission, recurring } : null } },
        onEmit: { Sent: () => Finished.Finished() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { path, set, value } = fields.cell("terms");
          const earned = {
            path,
            value: value ?? ("usual" as const),
            set: (next: Earned) => set(Predicate.isString(next) ? null : next),
          };
          return fields.form(
            fields.text(fields.cell("code"), { label: labels.code }),
            ...CommissionFields(fields, texts, ownCurrency, earned, { canBeNothing: false }),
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
