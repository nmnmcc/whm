/** The form for a promotion, whether it is new or there already. */
import { Array, pipe } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { currencies } from "#components/Profile";
import type { Wording } from "#components/Words";
import { Cycle } from "#domain/Cycle";
import type { Discount } from "#domain/Discount";
import { PromotionId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { PromotionInput } from "#domain/Promotions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { ProductChecks, type Shelves } from "./Parts.ts";

export class AddPromotion extends UiHttpApi.CommandService<AddPromotion>()("staff/AddPromotion", {
  ...commands,
  group: "catalog",
  endpoint: "addPromotion",
}) {}
export class EditPromotion extends UiHttpApi.CommandService<EditPromotion>()("staff/EditPromotion", {
  ...commands,
  group: "catalog",
  endpoint: "editPromotion",
}) {}

export const AddForm = Form.make("AddForm", {
  input: PromotionInput,
  command: AddPromotion,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", PromotionId, {
  input: PromotionInput,
  command: EditPromotion,
  args: (payload, id) => ({ params: { id }, payload }),
});
export const filled = Form.filled(PromotionInput);

type Values = typeof PromotionInput.Encoded;
type Off = typeof Discount.Encoded;

export const blank: Values = {
  code: "",
  discount: { _tag: "Percent", rate: noNumber },
  recurring: false,
  renewals: null,
  cycles: [],
  products: [],
  startsOn: null,
  endsOn: null,
  maxUses: null,
  oncePerCustomer: false,
  newCustomersOnly: false,
  notes: "",
};

export const PromotionInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  shelves: Shelves,
  /** Those on offer, the default one first. */
  offered: ReadonlyArray<Currency>,
) => {
  const fields = Fields.of(h, words, form);
  const own = texts.catalog.promotions;
  const { whole } = form;
  const { discount, recurring } = whole.value;
  const put = (next: Off): Values => ({ ...whole.value, discount: next });

  /** What is taken off at first, if another kind of discount is chosen. */
  const blankOff = (tag: Off["_tag"]): Off => {
    const currency = "currency" in discount ? discount.currency : (offered[0]?.code ?? "");
    switch (tag) {
      case "Percent":
        return { _tag: tag, rate: noNumber };
      case "Fixed":
      case "Override":
        return { _tag: tag, amount: "amount" in discount ? discount.amount : noNumber, currency };
      default:
        return { _tag: tag };
    }
  };

  const amount = () => {
    if (!("currency" in discount)) return null;
    const currency = Array.findFirst(offered, ({ code }) => code === discount.currency);
    return h.div
      .key("amount")
      .class("stack")
      .children(
        fields.select(
          { path: "discount.currency", value: discount.currency, set: (code) => put({ ...discount, currency: code }) },
          { label: own.currency, hint: own.currencyHint, options: currencies(words, offered) },
        ),
        currency._tag === "Some" &&
          fields.amount(
            { path: "discount.amount", value: discount.amount, set: (value) => put({ ...discount, amount: value }) },
            currency.value,
            { label: own.amount, hint: discount._tag === "Override" ? own.overrideHint : undefined },
          ),
      );
  };

  return form.root(h.form.class("stack stack-l")).children(
    h.section.class("form").children(
      fields.text(fields.cell("code"), { label: own.code, hint: own.codeHint }),
      fields.select(
        { path: "discount._tag", value: discount._tag, set: (tag) => put(blankOff(tag)) },
        {
          label: own.discount,
          options: [
            { value: "Percent", label: own.kinds.Percent },
            { value: "Fixed", label: own.kinds.Fixed },
            { value: "Override", label: own.kinds.Override },
            { value: "FreeSetup", label: own.kinds.FreeSetup },
          ],
        },
      ),
      discount._tag === "Percent" &&
        fields.rate(
          { path: "discount.rate", value: discount.rate, set: (rate) => put({ ...discount, rate }) },
          { label: own.rate },
        ),
      amount(),
    ),
    h.section.class("form").children(
      h.h2(own.duration),
      h.div
        .class("columns")
        .children(
          fields.optionalDay(fields.cell("startsOn"), { label: own.startsOn }),
          fields.optionalDay(fields.cell("endsOn"), { label: own.endsOn }),
        ),
      // There is no setup fee but the first.
      discount._tag !== "FreeSetup" &&
        fields.checkbox(fields.cell("recurring"), { label: own.recurring, hint: own.recurringHint }),
      discount._tag !== "FreeSetup" &&
        recurring &&
        fields.optionalInteger(fields.cell("renewals"), { label: own.renewals, none: own.allRenewals }),
    ),
    h.section.class("stack").children(
      h.h2(own.limits),
      fields.optionalInteger(fields.cell("maxUses"), { label: own.maxUses, none: own.unlimited }),
      fields.checkbox(fields.cell("oncePerCustomer"), { label: own.oncePerCustomer }),
      fields.checkbox(fields.cell("newCustomersOnly"), { label: own.newCustomersOnly }),
      ProductChecks(h, words, texts, fields, fields.cell("products"), shelves, {
        label: texts.catalog.forProducts,
        hint: own.productsHint,
      }),
      fields.checks(fields.cell("cycles"), {
        label: own.cycles,
        hint: own.cyclesHint,
        // What is free anyway needs no discount.
        options: pipe(
          Cycle.literals,
          Array.filter((cycle) => cycle !== "free" || Array.contains(whole.value.cycles, cycle)),
          Array.map((value) => ({ value, label: words.messages.vocabulary.cycle[value] })),
        ),
      }),
    ),
    h.section
      .class("form")
      .children(fields.area(fields.cell("notes"), { label: own.notes, hint: own.notesHint, rows: 2 })),
    fields.submit(words.messages.common.save),
  );
};
