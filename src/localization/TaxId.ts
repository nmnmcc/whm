/** The numbers under which tax authorities know people and companies. */
import { Option, String } from "effect";

import type { Party } from "#domain/Party";
import { read } from "#domain/TaxId";

import type { Messages } from "./Messages.ts";

const isOfIssuer = /^T\d{13}$/u;
const isOfCompany = /^\d{14}$/u;
const isOfPerson = /^\d{11}$/u;

/** What a tax number is called depends on where it is from. Brazil has names of its own, which are not translated. */
export const taxIdOf = (
  { country, taxId }: Pick<Party, "country" | "taxId">,
  { document }: Pick<Messages, "document">,
): string => {
  const plain = String.replace(/[^\dA-Z]/gu, "")(taxId);
  if (country === "BR" && isOfCompany.test(plain)) return `CNPJ: ${taxId}`;
  if (country === "BR" && isOfPerson.test(plain)) return `CPF: ${taxId}`;
  const kind =
    country === "JP" && isOfIssuer.test(plain) ? "registration" : Option.isSome(read(taxId)) ? "vat" : "other";
  return document.taxId[kind](taxId);
};
