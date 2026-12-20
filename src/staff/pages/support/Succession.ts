/** What is removed may be named by tickets, rules and plans. Staff say what those name instead. */
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const Succession = <M, Id extends string>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<{ readonly successor: Id | null }>,
  options: ReadonlyArray<{ readonly value: Id; readonly label: string }>,
  back: string,
) => {
  const fields = Fields.of(h, words, form);
  const { succession: own } = texts.support;
  return fields.form(
    fields.optionalSelect(fields.cell("successor"), {
      label: own.successor,
      hint: own.successorHint,
      isExpected: true,
      options,
    }),
    fields.finish(words.messages.common.remove, back),
  );
};
