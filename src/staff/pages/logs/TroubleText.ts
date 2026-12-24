/** Why something that wsctl does by itself has not worked. */
import { Option, Record } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { FailureEntry } from "#domain/Logs";
import { Trouble } from "#domain/Trouble";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** What wsctl was doing. Mails are known by what they are for. */
export const workName = (
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  { subject, task }: Pick<FailureEntry, "subject" | "task">,
): string => {
  const { task: names } = words.messages.vocabulary;
  const mails: Readonly<Record<string, string>> = texts.templates.title;
  const about = task === "mail" ? Option.getOrElse(Record.get(mails, subject), () => subject) : subject;
  return about === "" ? names[task] : texts.logs.failures.about(names[task], about);
};

export const TroubleText = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  trouble: Trouble,
) =>
  Trouble.match(trouble, {
    Rule: ({ detail, rule }) =>
      h.div(words.messages.rule[rule], detail !== null && h.div.class("written small").children(detail)),
    Elsewhere: ({ detail }) => h.div.class("written").children(detail),
    Fault: () => h.div(texts.logs.failures.fault),
  });
