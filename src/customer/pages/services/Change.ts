/** What the parts of the pages have in common that change a running service. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { explain, type Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import { Refused } from "#domain/Errors";
import type { Money } from "#domain/Money";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands } from "../../Client.ts";

export class ChangeService extends UiHttpApi.CommandService<ChangeService>()("customer/ChangeService", {
  ...commands,
  group: "services",
  endpoint: "change",
}) {}

const isRefused = Schema.is(Refused);

/** What is on offer for a service. The rules may forbid it for a while, which is a note and no failure. */
export const Offered = <M, A, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A) => C,
) =>
  Option.match(Option.filter(AsyncResult.error(result), isRefused), {
    onNone: () => Loaded(h, words, result, view),
    onSome: (refused) => h.p.class("faint").children(explain(refused, words)),
  });

/** When a change is made, and who gets money for it. */
export const consequenceOf = (
  { format }: Wording,
  { upgrade: own }: CustomerTexts["services"],
  { amount, currency }: Money,
): string =>
  amount > 0
    ? own.asInvoice(format.money({ amount, currency }))
    : amount < 0
      ? own.asCredit(format.money({ amount: Amount.negate(amount), currency }))
      : own.atOnce;
