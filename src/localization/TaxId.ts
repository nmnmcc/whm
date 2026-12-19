/** The numbers under which tax authorities know people and companies. */
import { String } from "effect";

import type { Party } from "#domain/Party";

import type { Messages } from "./Messages.ts";

/** The numbers of the European Union and of the United Kingdom begin with the country. */
const isForVat =
  /^(?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|GB|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[\dA-Z+*]{2,12}$/u;
const isOfIssuer = /^T\d{13}$/u;
const isOfCompany = /^\d{14}$/u;
const isOfPerson = /^\d{11}$/u;

/** What a tax number is called depends on where it is from. Brazil has names of its own, which are not translated. */
export const taxIdOf = (
  { country, taxId }: Pick<Party, "country" | "taxId">,
  { document }: Pick<Messages, "document">,
): string => {
  const plain = String.replace(/[^\dA-Z+*]/gu, "")(taxId);
  if (country === "BR" && isOfCompany.test(plain)) return `CNPJ: ${taxId}`;
  if (country === "BR" && isOfPerson.test(plain)) return `CPF: ${taxId}`;
  const kind = country === "JP" && isOfIssuer.test(plain) ? "registration" : isForVat.test(plain) ? "vat" : "other";
  return document.taxId[kind](taxId);
};
