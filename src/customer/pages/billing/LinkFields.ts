/** What is said of a link with which somebody else pays, wherever one is made. */
import { Array, Option, Schema } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { languages } from "#components/Profile";
import type { Wording } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import type { Language } from "#domain/Language";
import { LinkDays, PaymentLinkInput, usualDays } from "#domain/PaymentLinks";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

const { isEnclosed, language, note } = PaymentLinkInput.fields;

export const linkTerms = {
  note,
  /** A choice in a form is a text. */
  days: Schema.FiniteFromString.pipe(Schema.decodeTo(LinkDays)),
  language,
  isEnclosed,
};

export const usualTerms = (words: Wording) => ({
  note: "",
  days: `${usualDays}`,
  language: words.language,
  isEnclosed: true,
});

const longestNote = 500;

export const NoteField = <M, Whole extends object>(
  { format }: Wording,
  { billing: { share } }: CustomerTexts,
  fields: Fields.Fields<M, Whole>,
  cell: Form.Cell<string, Whole>,
) => fields.area(cell, { label: share.note, hint: share.longest(format.number(longestNote)) });

/** For how long the link is good, and the language of the mails about it. */
export const TermsFields = <M, Whole extends object>(
  h: Html.H<M>,
  { format, messages: { common }, today }: Wording,
  { billing: { share } }: CustomerTexts,
  fields: Fields.Fields<M, Whole>,
  terms: { readonly days: Form.Cell<string, Whole>; readonly language: Form.Cell<Language, Whole> },
) => {
  const lasting = Array.findFirst(LinkDays.literals, (value) => `${value}` === terms.days.value);
  return h.div.class("form-pairs").children(
    h.div.class("stack").children(
      fields.select(terms.days, {
        label: share.lasting,
        ...Option.match(lasting, {
          onNone: () => ({}),
          onSome: (value) => ({ hint: share.until(format.day(addDays(today, value))) }),
        }),
        options: Array.map(LinkDays.literals, (value) => ({ value: `${value}`, label: format.days(value) })),
      }),
      fields.select(terms.language, { label: common.language, options: languages }),
    ),
  );
};
