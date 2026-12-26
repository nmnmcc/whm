/** The fields of something that is to be invoiced, whether it is new or changes, and its plan in words. */
import { Array, Function, Option, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { type BillableEdit, type BillableEntry, costOf, type Payer, PlanInput, Step, Worth } from "#domain/Billables";
import { CalendarDate } from "#domain/CalendarDate";
import { usualDays } from "#domain/Invoices";
import { noNumber } from "#domain/Problem";
import * as Translated from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { ProductField } from "../../ProductField.ts";
import { TaxField } from "../../TaxField.ts";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

type Written = typeof BillableEdit.Encoded;
type WrittenPlan = Written["plan"];
type Tag = PlanInput["_tag"] | "Over";

const readWorth = Schema.decodeOption(Worth);

/** When something is invoiced: not planned, on a day, or again and again from a day on. */
export const planText = ({ texts, words }: Reads, { nextOn, plan }: Pick<BillableEntry, "nextOn" | "plan">): string => {
  const own = texts.billing.billables;
  const { count, day } = words.format;
  return plan === null
    ? own.states.over
    : PlanInput.match(plan, {
        Held: () => own.states.held,
        NextInvoice: () => (nextOn === null ? own.nextOn : own.joined(own.nextOn, day(nextOn))),
        On: (on) => day(on.day),
        Every: ({ day: next, every, step }) => own.joined(day(next), own.interval(step, count(every))),
      });
};

const tagOf = (plan: WrittenPlan): Tag => plan?._tag ?? "Over";

/** What has a day of its own, and with it what is agreed of its invoice. */
const datedOf = (plan: WrittenPlan) => (plan !== null && "daysToPay" in plan ? plan : null);

export const BillableFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: Reads,
  form: Fields.Parts<Whole>,
  {
    description,
    note,
    plan,
    taxable,
    worth,
  }: {
    readonly description: Form.Cell<string, Whole>;
    readonly worth: Form.Cell<Written["worth"], Whole>;
    readonly taxable: Form.Cell<boolean, Whole>;
    readonly plan: Form.Cell<WrittenPlan, Whole>;
    readonly note: Form.Cell<string, Whole>;
  },
  {
    before = null,
    kinds,
    payer: { currency, email, language, nextInvoiceOn, taxes },
    take,
  }: {
    readonly payer: Payer;
    readonly kinds: ReadonlyArray<Tag>;
    /** The form with the words and the price of a product. */
    readonly take: (values: Pick<Written, "description" | "taxable" | "worth">) => Whole;
    /** What it is until the form is sent, if it is there already. What somebody changes says what it was. */
    readonly before?: Written | null;
  },
) => {
  const { billing, setup } = texts;
  const own = billing.billables;
  const { format, messages, today } = words;
  const { common, document } = messages;
  const fields = Fields.of(h, words, form);

  const was = <A>(now: A, former: A | null | undefined, show: (former: A) => string) =>
    former === undefined || former === null || former === now ? undefined : billing.money.before(show(former));
  const amount = Fields.amountsOf(words, currency).show;
  const answer = (isSo: boolean) => (isSo ? common.yes : common.no);

  const cost = worth.value;
  const [formerFixed, formerHours] =
    before === null ? [] : before.worth._tag === "Fixed" ? [before.worth] : [undefined, before.worth];
  const worths: Readonly<Record<Worth["_tag"], { readonly label: string; readonly blank: Written["worth"] }>> = {
    Fixed: { label: own.fixed, blank: { _tag: "Fixed", amount: noNumber } },
    Hours: { label: own.byHours, blank: { _tag: "Hours", hours: noNumber, rate: noNumber } },
  };

  const planned = plan.value;
  const dated = datedOf(planned);
  const formerDated = before === null ? null : datedOf(before.plan);
  const formerEvery = formerDated?._tag === "Every" ? formerDated : undefined;
  // Whoever goes from a day to an interval means the same day, and the same terms.
  const terms =
    dated === null
      ? { day: today, daysToPay: usualDays, notify: true }
      : Struct.pick(dated, ["day", "daysToPay", "notify"]);
  const plans: Readonly<Record<Tag, { readonly label: string; readonly plan: WrittenPlan }>> = {
    Held: { label: own.states.held, plan: { _tag: "Held" } },
    NextInvoice: { label: own.nextOn, plan: { _tag: "NextInvoice" } },
    On: { label: own.onDay, plan: { _tag: "On", ...terms } },
    Every: { label: own.again, plan: { _tag: "Every", ...terms, every: 1, step: "month", left: null } },
    Over: { label: own.over, plan: null },
  };
  const remaining = (left: number | null) => (left === null ? own.endless : format.number(left));

  return h.div.class("form-pairs stack stack-l").children(
    h.div.class("stack").children(
      ProductField(h, { texts, words }, form, currency, ({ name, price, taxable: isTaxed }) =>
        take({
          description: Translated.resolve(name, [language]),
          taxable: isTaxed,
          worth: { _tag: "Fixed", amount: price },
        }),
      ),
      fields.text(description, {
        label: document.description,
        hint: was(description.value, before?.description, Function.identity),
      }),
    ),
    fields.segments(
      { path: "worthKind", value: cost._tag, set: (tag) => worth.set(worths[tag].blank) },
      {
        label: own.worth,
        hint: was(cost._tag, before?.worth._tag, (tag) => worths[tag].label),
        options: Array.map(["Fixed", "Hours"] as const, (value) => ({ value, label: worths[value].label })),
      },
    ),
    h.div.class("stack").children(
      cost._tag === "Fixed"
        ? fields.amount(Form.at({ ...worth, value: cost }, "amount"), currency, {
            label: document.amount,
            hint: was(cost.amount, formerFixed?.amount, amount),
          })
        : fields.decimal(Form.at({ ...worth, value: cost }, "hours"), {
            label: own.hours,
            hint: was(cost.hours, formerHours?.hours, format.decimal),
          }),
      cost._tag === "Hours" &&
        fields.amount(Form.at({ ...worth, value: cost }, "rate"), currency, {
          label: own.rate,
          hint: was(cost.rate, formerHours?.rate, amount),
        }),
      TaxField(fields, words, texts, taxable, taxes, ({ taxed, untaxed }) =>
        was(taxable.value, before?.taxable, (isTaxed) => (isTaxed ? taxed : untaxed)),
      ),
    ),
    fields.segments(
      { path: "planKind", value: tagOf(planned), set: (tag) => plan.set(plans[tag].plan) },
      {
        label: own.plan,
        hint: was(tagOf(planned), before === null ? null : tagOf(before.plan), (tag) => plans[tag].label),
        options: Array.map(kinds, (value) => ({ value, label: plans[value].label })),
      },
    ),
    dated !== null &&
      h.div.class("stack").children(
        fields.day(Form.at({ ...plan, value: dated }, "day"), {
          label: own.nextOn,
          hint: was(dated.day, formerDated?.day, (day) => format.day(CalendarDate.make(day))),
        }),
        fields.integer(Form.at({ ...plan, value: dated }, "daysToPay"), {
          label: own.daysToPay,
          unit: setup.settings.units.days(format.count(dated.daysToPay)),
          hint: was(dated.daysToPay, formerDated?.daysToPay, format.number),
        }),
        dated._tag === "Every" &&
          fields.integer(Form.at({ ...plan, value: dated }, "every"), {
            label: own.period,
            hint: was(dated.every, formerEvery?.every, format.number),
          }),
        dated._tag === "Every" &&
          fields.select(Form.at({ ...plan, value: dated }, "step"), {
            label: own.step,
            hint: was(dated.step, formerEvery?.step, (step) => own.steps[step]),
            options: Array.map(Step.literals, (value) => ({ value, label: own.steps[value] })),
          }),
        dated._tag === "Every" &&
          fields.optionalInteger(Form.at({ ...plan, value: dated }, "left"), {
            label: own.left,
            none: own.endless,
            // No number is a number of times too: without an end.
            hint:
              formerEvery === undefined || formerEvery.left === dated.left
                ? undefined
                : billing.money.before(remaining(formerEvery.left)),
          }),
        fields.checkbox(Form.at({ ...plan, value: dated }, "notify"), {
          label: billing.money.mailTo(email),
          hint: was(dated.notify, formerDated?.notify, answer),
        }),
      ),
    fields.text(note, {
      label: billing.internalNote,
      hint: was(note.value, before === null || before.note === "" ? null : before.note, Function.identity),
    }),
    (planned?._tag === "NextInvoice" || cost._tag === "Hours") &&
      h.div
        .class("stack stack-s")
        .attr("role", "status")
        .children(
          planned?._tag === "NextInvoice" &&
            h.ul
              .class("brief")
              .children(
                h.li.children(
                  h.span(own.nextOn),
                  h.span.children(nextInvoiceOn === null ? "–" : format.day(nextInvoiceOn)),
                ),
              ),
          cost._tag === "Hours" &&
            h.p.class("sum-total").children(
              h.span(document.amount),
              h.strong.class("figure").children(
                Option.match(readWorth(cost), {
                  onNone: () => "–",
                  onSome: (known) => format.money({ amount: costOf(known), currency }),
                }),
              ),
            ),
        ),
  );
};
