/** What an account receives of its documents, Peppol IDs and e-invoices, as both sides enter and show them. */
import { Array, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { type Format, type Receiving, Syntax } from "#domain/Electronic";
import { type ParticipantId, type Scheme, schemes } from "#domain/Peppol";
import type { SiteView } from "#domain/Site";

import { DownloadButton } from "./Button.ts";
import type { Fields, Labelled } from "./Fields.ts";
import * as Form from "./Form.ts";
import type { Wording } from "./Words.ts";

type Written = typeof ParticipantId.Encoded;

const firstScheme: Scheme = "0002";

/** The schemes of Peppol IDs, each by its code and the short name that Peppol gives it. */
const schemeOptions = Array.map(Struct.keys(schemes), (scheme) => ({
  value: scheme,
  label: `${scheme} ${schemes[scheme]}`,
}));

/** A Peppol ID that may be missing: a scheme and the identifier within it. */
export const PeppolIdFields = <M, Whole extends object>(
  h: Html.H<M>,
  { messages }: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<Written | null, Whole>,
  options: Labelled,
) => {
  const { einvoice } = messages.common;
  return fields.switched(cell, { ...options, start: { scheme: firstScheme, value: "" } }, (id) =>
    h.div
      .class("stack")
      .children(
        fields.select(Form.at(id, "scheme"), { label: einvoice.peppolScheme, options: schemeOptions }),
        fields.text(Form.at(id, "value"), { label: einvoice.peppolValue }),
      ),
  );
};

/** The names of the formats, for a choice among them. */
export const formatOptions = ({ messages }: Wording, formats: ReadonlyArray<Format>) =>
  Array.map(formats, (value) => ({ value, label: messages.vocabulary.einvoiceFormat[value] }));

/** What an account receives, and what electronic documents for it name. Only public buyers in Germany have a Leitweg-ID. */
export const ReceivingFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<typeof Receiving.Encoded, Whole>,
  { offered, usual }: { readonly offered: ReadonlyArray<Format>; readonly usual: Format },
  country: string | undefined,
) => {
  const { einvoice } = words.messages.common;
  const leitwegId = Form.at(cell, "leitwegId");
  return h.div.class("stack").children(
    fields.optionalSelect(Form.at(cell, "format"), {
      label: einvoice.format,
      none: einvoice.usual(words.messages.vocabulary.einvoiceFormat[usual]),
      options: formatOptions(words, offered),
    }),
    (country === "DE" || leitwegId.value !== null) && fields.optionalText(leitwegId, { label: einvoice.leitwegId }),
    fields.text(Form.at(cell, "reference"), { label: einvoice.reference }),
    PeppolIdFields(h, words, fields, Form.at(cell, "peppolId"), { label: einvoice.peppol }),
  );
};

/** A Peppol ID as people read it. */
export const peppolIdText = ({ scheme, value }: ParticipantId): string => `${scheme}:${value}`;

/** The e-invoice of a document in each syntax, as buttons beside the one for its PDF. */
export const ElectronicButtons = <M>(
  h: Html.H<M>,
  { messages }: Wording,
  site: Pick<SiteView, "url">,
  pathOf: (syntax: Syntax) => string,
) =>
  Array.map(Syntax.literals, (syntax) =>
    DownloadButton(h, site, { label: messages.common.einvoice[syntax], path: pathOf(syntax) }),
  );

/** The same as links, as a row of a table has them. */
export const ElectronicLinks = <M>(h: Html.H<M>, { messages }: Wording, hrefOf: (syntax: Syntax) => string) =>
  h.span.class("row").children(
    Array.map(Syntax.literals, (syntax) =>
      h.a
        .key(syntax)
        .attrs({ href: hrefOf(syntax), rel: "external", download: "" })
        .children(messages.common.einvoice[syntax]),
    ),
  );
