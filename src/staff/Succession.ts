/**
 * What is removed may be named by tickets, projects, rules and plans. Staff say
 * what those name instead, and the hint says what that is.
 */
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const Succession = <M, Id extends string>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<{ readonly successor: Id | null }>,
  {
    back,
    hint,
    options,
  }: {
    readonly options: ReadonlyArray<{ readonly value: Id; readonly label: string }>;
    readonly hint: string;
    readonly back: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  return fields.form(
    fields.optionalSelect(fields.cell("successor"), {
      label: texts.support.succession.successor,
      hint,
      isExpected: true,
      options,
    }),
    fields.finish(words.messages.common.remove, back),
  );
};
