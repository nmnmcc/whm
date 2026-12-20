/** The fields of something that is to be invoiced, whether it is new or changes, and its plan in words. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { type BillableEdit, PlanInput, Step, type Worth } from "#domain/Billables";
import type { Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import * as Translated from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { ProductField } from "../../ProductField.ts";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

type Written = typeof BillableEdit.Encoded;
type WrittenPlan = Written["plan"];
type Tag = PlanInput["_tag"] | "Over";

export const planText = ({ texts, words }: Reads, plan: PlanInput | null): string => {
  const own = texts.billing.billables;
  const { count, day } = words.format;
  return plan === null
    ? own.over
    : PlanInput.match(plan, {
        Held: () => own.held,
        NextInvoice: () => own.nextInvoice,
        On: (on) => own.on(day(on.day)),
        Every: ({ day: next, every, left, step }) =>
          own.repeated(own.interval(step, count(every)), day(next), left === null ? null : count(left)),
      });
};

export const BillableFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: Reads,
  form: Fields.Parts<Whole>,
  {
    description,
    plan,
    taxable,
    worth,
  }: {
    readonly description: Form.Cell<string, Whole>;
    readonly worth: Form.Cell<Written["worth"], Whole>;
    readonly taxable: Form.Cell<boolean, Whole>;
    readonly plan: Form.Cell<WrittenPlan, Whole>;
  },
  {
    currency,
    kinds,
    language,
    take,
  }: {
    readonly currency: Currency;
    /** The language in which the customer reads it. */
    readonly language: Language;
    readonly kinds: ReadonlyArray<Tag>;
    /** The form with the words and the price of a product. */
    readonly take: (values: Pick<Written, "description" | "taxable" | "worth">) => Whole;
  },
) => {
  const own = texts.billing.billables;
  const fields = Fields.of(h, words, form);
  const { today } = words;
  const worths: Readonly<Record<Worth["_tag"], Written["worth"]>> = {
    Fixed: { _tag: "Fixed", amount: noNumber },
    Hours: { _tag: "Hours", hours: noNumber, rate: noNumber },
  };
  const plans: Readonly<Record<Tag, { readonly label: string; readonly plan: WrittenPlan }>> = {
    Held: { label: own.held, plan: { _tag: "Held" } },
    NextInvoice: { label: own.nextInvoice, plan: { _tag: "NextInvoice" } },
    On: { label: own.onDay, plan: { _tag: "On", day: today } },
    Every: { label: own.again, plan: { _tag: "Every", day: today, every: 1, step: "month", left: null } },
    Over: { label: own.over, plan: null },
  };
  const cost = worth.value;
  const planned = plan.value;

  return h.div.class("stack").children(
    ProductField(h, { texts, words }, form, currency, ({ name, price, taxable: isTaxed }) =>
      take({
        description: Translated.resolve(name, [language]),
        taxable: isTaxed,
        worth: { _tag: "Fixed", amount: price },
      }),
    ),
    fields.text(description, { label: words.messages.document.description }),
    fields.select(
      { path: "worthKind", value: cost._tag, set: (tag) => worth.set(worths[tag]) },
      {
        label: own.worth,
        options: [
          { value: "Fixed", label: own.fixed },
          { value: "Hours", label: own.byHours },
        ],
      },
    ),
    cost._tag === "Fixed"
      ? fields.amount(Form.at({ ...worth, value: cost }, "amount"), currency, {
          label: words.messages.document.amount,
        })
      : h.div
          .class("row")
          .children(
            fields.decimal(Form.at({ ...worth, value: cost }, "hours"), { label: own.hours }),
            fields.amount(Form.at({ ...worth, value: cost }, "rate"), currency, { label: own.rate }),
          ),
    fields.checkbox(taxable, { label: texts.billing.lines.taxable }),
    fields.select(
      { path: "planKind", value: planned?._tag ?? "Over", set: (tag) => plan.set(plans[tag].plan) },
      {
        label: own.plan,
        hint: planned?._tag === "NextInvoice" ? own.nextInvoiceHint : undefined,
        options: Array.map(kinds, (value) => ({ value, label: plans[value].label })),
      },
    ),
    planned?._tag === "On" &&
      fields.day(Form.at({ ...plan, value: planned }, "day"), { label: own.day, hint: own.dayHint }),
    planned?._tag === "Every" &&
      h.div.class("stack").children(
        fields.day(Form.at({ ...plan, value: planned }, "day"), { label: own.nextDay, hint: own.dayHint }),
        h.div.class("row").children(
          fields.integer(Form.at({ ...plan, value: planned }, "every"), { label: own.every }),
          fields.select(Form.at({ ...plan, value: planned }, "step"), {
            label: own.step,
            options: Array.map(Step.literals, (value) => ({ value, label: own.steps[value] })),
          }),
        ),
        fields.optionalInteger(Form.at({ ...plan, value: planned }, "left"), { label: own.left, none: own.endless }),
      ),
  );
};
