/** What a project costs its customer, as staff agree on it: one price, the time that is worked, or nothing. */
import { Array, Function } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import { noNumber } from "#domain/Problem";
import type { ProjectCosts, ProjectPayer, ProjectWay } from "#domain/Projects";
import { PriceInvoicing } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Written = typeof ProjectCosts.Encoded;
type Terms = Written["terms"];

/** What each way begins with. A price waits until the work is done, unless staff say otherwise. */
const beginning = (price: number | null) =>
  ({
    Fixed: { _tag: "Fixed", amount: price ?? noNumber, invoicing: "done" },
    Hours: { _tag: "Hours", rate: null },
    Free: { _tag: "Free" },
    Ordered: { _tag: "Ordered" },
  }) as const satisfies { readonly [Tag in Terms["_tag"]]: Extract<Terms, { readonly _tag: Tag }> };

/** What a project costs that begins with a task list, or with none. There is no price without somebody who pays it. */
export const listed = (way: ProjectWay, price: number | null, hasPayer: boolean): Written => ({
  terms: beginning(price)[way === "Fixed" && !hasPayer ? "Hours" : way],
  hours: null,
});

/** Without somebody who pays there is no currency, and so neither a price nor a rate. */
export const CostsFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  costs: Form.Cell<Written, Whole>,
  {
    isOrdered = false,
    payer,
    price = null,
  }: {
    readonly payer: Pick<ProjectPayer, "currency" | "rate"> | null;
    /** What the product of its task list costs. */
    readonly price?: number | null;
    /** Whether it has come with an order, which staff may change but not claim. */
    readonly isOrdered?: boolean;
  },
) => {
  const { format, messages } = words;
  const { project: shown } = messages.common;
  const { invoicing, projectField, projectTerms } = messages.vocabulary;
  const { newProject: own } = texts.projects;
  const fields = Fields.of(h, words, form);
  const terms = Form.at(costs, "terms");
  const { value } = terms;
  /** What an amount reads as, if there is one yet and a currency for it. */
  const priced = (amount: number | null | undefined, written: (money: string) => string = Function.identity) =>
    payer === null || amount === null || amount === undefined || !Number.isFinite(amount)
      ? {}
      : { end: written(format.money({ amount: Amount.Amount.make(amount), currency: payer.currency })) };
  const ends = {
    Fixed: priced(value._tag === "Fixed" ? value.amount : null),
    Hours: priced((value._tag === "Hours" ? value.rate : null) ?? payer?.rate, shown.hourly),
    Free: priced(0),
    Ordered: {},
  };
  const ways: ReadonlyArray<Terms["_tag"]> =
    payer === null ? ["Hours", "Free"] : ["Fixed", "Hours", "Free", ...(isOrdered ? ["Ordered" as const] : [])];
  const usual = priced(payer?.rate, own.usual).end;
  return Part(
    h,
    { title: projectField.terms },
    h.div.class("unlabelled").children(
      fields.radios<Terms["_tag"]>(
        { path: terms.path, value: value._tag, set: (tag) => terms.set(beginning(price)[tag]) },
        {
          label: projectField.terms,
          options: Array.map(ways, (tag) => ({ value: tag, label: projectTerms[tag], ...ends[tag] })),
        },
      ),
    ),
    h.div.class("columns columns-s").children(
      payer !== null &&
        value._tag === "Fixed" && [
          fields.amount(Form.at({ ...terms, value }, "amount"), payer.currency, { label: shown.price }),
          fields.select(Form.at({ ...terms, value }, "invoicing"), {
            label: projectField.invoicing,
            options: Array.map(PriceInvoicing.literals, (when) => ({ value: when, label: invoicing[when] })),
          }),
        ],
      payer !== null &&
        value._tag === "Hours" &&
        fields.optionalAmount(Form.at({ ...terms, value }, "rate"), payer.currency, {
          label: shown.rate,
          ...(usual === undefined ? {} : { none: usual }),
        }),
      fields.optionalDecimal(Form.at(costs, "hours"), { label: projectField.hours, unit: own.hours }),
    ),
  );
};
