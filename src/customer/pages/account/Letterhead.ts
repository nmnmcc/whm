/** Whom an invoice names, written as it stands on the document. */
import { Array, Option, Schema, String } from "effect";
import type { Html } from "effect/ui/html";

import { WrittenAddress } from "#components/Address";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import { Address, type Whereabouts } from "#domain/Address";
import { CountryCode } from "#domain/Text";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { taxIdOf } from "#localization/TaxId";

import { CustomerRoute } from "../../routes.ts";

interface Written {
  readonly name: string;
  readonly company: string;
  readonly address: typeof Whereabouts.Encoded | null;
  readonly taxId: string;
}

export const Letterhead = <M>(
  h: Html.H<M>,
  words: Wording,
  { account, titles }: CustomerTexts,
  {
    payer,
    seller,
    written: { address, company, name, taxId },
  }: {
    readonly seller: string;
    /** The contact whom invoices are written to instead. */
    readonly payer: string | null;
    readonly written: Written;
  },
) => {
  const { letterhead: own } = account;
  const country = Option.getOrNull(Schema.decodeOption(CountryCode)(address?.country ?? ""));
  return payer === null
    ? Part(
        h,
        { title: own.title },
        h.div.class("letterhead").children(
          h.div.children(
            h.p.class("faint small").children(seller),
            h.div.children(
              ...Array.map(Array.filter([company, name], String.isNonEmpty), (line, index) =>
                h.div.key(`${index}`).children(line),
              ),
              // What is not an address yet is not written.
              Option.match(Schema.decodeUnknownOption(Address)(address), {
                onNone: () => null,
                onSome: (whole) => WrittenAddress(h, { props: { address: whole } }),
              }),
              country !== null && h.div(words.format.country(country)),
              taxId !== "" && h.div(taxIdOf({ country, taxId }, words.messages)),
            ),
          ),
        ),
      )
    : Part(
        h,
        { title: own.title, more: h.a.attr("href", CustomerRoute.Contacts.href()).children(titles.Contacts) },
        h.p(own.isElsewhere(payer)),
      );
};
