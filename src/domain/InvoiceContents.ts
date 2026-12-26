/** What the lines of an invoice are for, in a few words. */
import { Schema } from "effect";

import { HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

export const InvoiceContent = Schema.TaggedUnion({
  Service: { name: TranslatedLine },
  Domain: { name: HostName },
  Other: { description: Schema.String },
});
export type InvoiceContent = typeof InvoiceContent.Type;
