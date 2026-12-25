/** What affiliates earn with a product. It holds from the next payment on, so that it never waits in the draft. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { ProductCommissionChoice } from "#domain/Affiliates";
import { ProductId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CommissionFields, type Earned } from "../../CommissionFields.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetCommission extends UiHttpApi.QueryService<GetCommission>()("staff/GetProductCommission", {
  ...queries,
  group: "catalog",
  endpoint: "commission",
}) {}
class SetCommission extends UiHttpApi.CommandService<SetCommission>()("staff/SetProductCommission", {
  ...commands,
  group: "catalog",
  endpoint: "setCommission",
}) {}

const CommissionForm = Form.about("ProductCommissionForm", ProductId, {
  input: ProductCommissionChoice,
  command: SetCommission,
  args: (payload, id) => ({ params: { id }, payload }),
});

type Choice = typeof ProductCommissionChoice.Encoded;

const earnedIn = ({ commission }: Choice): Earned => {
  if (commission === null) return "usual";
  return commission._tag === "None" ? "nothing" : Struct.omit(commission, ["_tag"]);
};
const choiceOf = (earned: Earned): Choice["commission"] => {
  if (earned === "usual") return null;
  return earned === "nothing" ? { _tag: "None" } : { _tag: "Own", ...earned };
};

export const ProductCommissions = Html.component({
  name: "ProductCommissions",
  props: Schema.Struct({ id: ProductId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { choice: { query: GetCommission, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const [ownCurrency] = visit.site.currencies;
      return Loaded(h, words, h.queries.choice, (initial) =>
        CommissionForm(h, {
          props: { subject: h.props.id, initial },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { path, set, value } = fields.cell("commission");
            const earned = {
              path,
              value: earnedIn({ commission: value }),
              set: (next: Earned) => set(choiceOf(next)),
            };
            return fields.sheet(
              fields.group(
                "commission",
                { label: texts.billing.affiliate.commission },
                ...CommissionFields(fields, texts, ownCurrency, earned, { canBeNothing: true }),
              ),
              fields.save("side"),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetCommission.layer, SetCommission.layer]));
