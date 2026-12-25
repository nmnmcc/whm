/** The mails and the files of the account are read on pages that look like one, with a way to each kind of them. */
import { Array, Number, Option, pipe, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Views } from "#components/Views";
import type { Wording } from "#components/Words";
import type { MailFilter, MailSummary } from "#domain/Mail";
import { OwnMailKind } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";

export class SumUpMails extends UiHttpApi.QueryService<SumUpMails>()("customer/SumUpMails", {
  ...queries,
  group: "ownMails",
  endpoint: "summary",
}) {}

/** Leads to the mails, to those of each kind that there are, and to the files. */
export const MailViews = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: CustomerTexts; readonly words: Wording },
  result: AsyncResult.AsyncResult<MailSummary, unknown>,
  current: OwnMailKind | "all" | "files",
  /** What is looked for among the mails, which stays when somebody looks at another kind. */
  sought: Omit<MailFilter, "before" | "kind"> = {},
) => {
  const { common, vocabulary } = words.messages;
  const summary = AsyncResult.value(result);
  const numberOf = (count: (summary: MailSummary) => number) =>
    Option.getOrUndefined(Option.map(summary, (known) => words.format.number(count(known))));
  const mailsOf = (kind: OwnMailKind) =>
    pipe(
      summary,
      Option.flatMap(({ kinds }) => Array.findFirst(kinds, (one) => one.kind === kind)),
      Option.match({ onNone: () => 0, onSome: ({ mails }) => mails }),
    );
  return Views(h, texts.account.mails.kind, [
    {
      label: common.any,
      count: numberOf(({ kinds }) => Number.sumAll(Array.map(kinds, Struct.get("mails")))),
      isCurrent: current === "all",
      href: CustomerRoute.Mails.href({ search: sought }),
    },
    {
      label: texts.titles.Files,
      count: numberOf(Struct.get("files")),
      isCurrent: current === "files",
      href: CustomerRoute.Files.href(),
    },
    ...Array.map(
      Array.filter(OwnMailKind.literals, (kind) => kind === current || mailsOf(kind) > 0),
      (kind) => ({
        label: vocabulary.mailKind[kind],
        count: words.format.number(mailsOf(kind)),
        isCurrent: kind === current,
        href: CustomerRoute.Mails.href({ search: { ...sought, kind } }),
      }),
    ),
  ]);
};
