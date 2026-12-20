/** What the operator says in place of the texts of wsctl, one language at a time. */
import { Schema } from "effect";

import { Language } from "./Language.ts";
import { Notes } from "./Text.ts";

/** A text by its key, which says where it stands in the catalogs, and what is said instead. */
export const OwnWords = Schema.Record(Schema.String, Schema.String);
export type OwnWords = typeof OwnWords.Type;

/** A text that can be said differently. What changes in it stands there as `{{1}}`, `{{2}}` and so on. */
export const UsualText = Schema.Struct({ id: Schema.String, usual: Schema.String, own: Schema.NullOr(Schema.String) });
export type UsualText = typeof UsualText.Type;

/** As many as one can look through. Who wants another one searches for it. */
export const mostTexts = 100;

export const TextSearch = Schema.Struct({
  language: Language,
  search: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
});

/** An empty text brings back the one of wsctl. */
export const OwnTextInput = Schema.Struct({
  language: Language,
  id: Schema.String.check(Schema.isMaxLength(200)),
  text: Notes.check(Schema.isMaxLength(5000)),
});
