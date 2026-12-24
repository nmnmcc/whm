/** What the server finds that something brings with it which staff are about to do, above the button that does it. */
import { Array, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { type Effect, Effects } from "#components/Effects";
import { explain, type Failure } from "#components/Failure";
import type { Wording } from "#components/Words";
import { Consequence, type Consequences as Found } from "#domain/Consequences";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { serviceTitle } from "./Links.ts";

/** What is asked for is not complete before the form is. Until then, and if there is nothing, nothing is said. */
export const Consequences = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  result: AsyncResult.AsyncResult<Found, Failure>,
) => {
  const { format } = words;
  const { consequences: own } = texts.frame;
  const failure = AsyncResult.error(result);
  // Why it is refused counts more than what it was before.
  if (Option.isSome(failure)) return h.p.class("notice notice-bad").children(explain(failure.value, words));
  const found = Option.getOrElse(AsyncResult.value(result), (): Found => []);
  if (Array.isReadonlyArrayEmpty(found)) return null;
  const effectOf = Consequence.match({
    Mails: ({ count }): Effect => ({ icon: "mail", name: own.mails, end: format.number(count) }),
    Suspension: ({ from, service, to }): Effect => ({
      icon: "suspend",
      name: own.suspension(serviceTitle(words, texts, service)),
      end: to === null ? own.never : format.day(to),
      ...(from === null ? {} : { before: format.day(from) }),
    }),
  });
  return Effects(h, words, Array.map(found, effectOf));
};
