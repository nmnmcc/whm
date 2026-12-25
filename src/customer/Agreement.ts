/** What of the operator's own rules somebody accepts who orders or becomes a customer, unless there are none. */
import { Array, Schema } from "effect";

import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { expects } from "#domain/Problem";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

const isTrue = (value: boolean): boolean => value;

/** Whether they are accepted, without which nothing is sent. */
export const Agreed = Schema.Boolean.check(Schema.makeFilter(isTrue, expects("terms_accepted")));

export const Agreement = <M, Whole extends object>(
  { frame }: CustomerTexts,
  fields: Fields<M, Whole>,
  cell: Cell<boolean, Whole>,
  /** Where each of them is. */
  { privacyUrl = null, termsUrl }: { readonly termsUrl: string | null; readonly privacyUrl?: string | null },
) => {
  if (termsUrl === null) return null;
  return fields.checkbox(cell, {
    label: Array.join(frame.accept(frame.terms, privacyUrl === null ? null : frame.privacy), ""),
    content: (h) => {
      const link = (label: string, url: string) => h.a.key(url).attrs({ href: url, target: "_blank" }).children(label);
      return frame.accept(link(frame.terms, termsUrl), privacyUrl === null ? null : link(frame.privacy, privacyUrl));
    },
  });
};
