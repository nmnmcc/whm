/** What search engines show of a page, where the operator wants to say it otherwise than on the page itself. */
import { Schema } from "effect";

import { MaybeLine } from "./Front.ts";
import { TranslatedNotes } from "./Translated.ts";

export const SearchTexts = Schema.Struct({ title: MaybeLine, description: TranslatedNotes });
export type SearchTexts = typeof SearchTexts.Type;

export const noSearchTexts = { title: {}, description: {} } as const satisfies SearchTexts;

/** The same for a reader. Nothing where the page speaks for itself. */
export const SearchTextsView = Schema.Struct({
  title: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String),
});
