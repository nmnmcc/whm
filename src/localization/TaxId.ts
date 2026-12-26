/** The numbers under which tax authorities know people and companies. */
import { Option, String } from "effect";

import type { Party } from "#domain/Party";
import { read } from "#domain/TaxId";

import type { Messages } from "./Messages.ts";

const isOfIssuer = /^T\d{13}$/u;
const isOfCompany = /^\d{14}$/u;
const isOfPerson = /^\d{11}$/u;

/** A tax number with its name, which depends on where it is from. Brazil has names of its own, which are not translated. */
export const taxIdOf = (
  { country, taxId }: Pick<Party, "country" | "taxId">,
  { document }: Pick<Messages, "document">,
): { readonly label: string; readonly value: string } => {
  const plain = String.replace(/[^\dA-Z]/gu, "")(taxId);
  if (country === "BR" && isOfCompany.test(plain)) return { label: "CNPJ", value: taxId };
  if (country === "BR" && isOfPerson.test(plain)) return { label: "CPF", value: taxId };
  const kind =
    country === "JP" && isOfIssuer.test(plain) ? "registration" : Option.isSome(read(taxId)) ? "vat" : "other";
  return { label: document.taxId[kind], value: taxId };
};

/** The same in one line. */
export const taxIdLine = (party: Pick<Party, "country" | "taxId">, messages: Pick<Messages, "document">): string => {
  const { label, value } = taxIdOf(party, messages);
  return messages.document.field(label, value);
};
