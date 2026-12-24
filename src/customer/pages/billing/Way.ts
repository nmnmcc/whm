/** By what something is paid as soon as it is ordered: a payment method that is kept, or in whatever way its invoice offers. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import type { Wording } from "#components/Words";
import { PayMethodId } from "#domain/Ids";
import type { PayMethodView } from "#domain/Payments";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { methodName } from "./Charged.ts";

export class ListPayMethods extends UiHttpApi.QueryService<ListPayMethods>()("customer/ListPayMethods", {
  ...queries,
  group: "billing",
  endpoint: "payMethods",
}) {}

export const otherWay = "other";
export const Way = Schema.Union([PayMethodId, Schema.Literal(otherWay)]);
export type Way = typeof Way.Type;

export const usableIn = <E>(
  methods: AsyncResult.AsyncResult<ReadonlyArray<PayMethodView>, E>,
): ReadonlyArray<PayMethodView> =>
  Array.filter(
    Option.getOrElse(AsyncResult.value(methods), () => []),
    ({ isUsable }) => isUsable,
  );

/** The method that is charged. As long as nothing was chosen it is the usual one. */
export const methodOf = (
  usable: ReadonlyArray<PayMethodView>,
  way: string | null,
  usual: PayMethodId | null,
): PayMethodView | null =>
  pipe(
    way === null
      ? pipe(
          Array.findFirst(usable, ({ id }) => id === usual),
          Option.orElse(() => Array.findFirst(usable, ({ isDefault }) => isDefault)),
        )
      : Array.findFirst(usable, ({ id }) => id === way),
    Option.getOrNull,
  );

export const WayField = <M>(
  h: Html.H<M>,
  words: Wording,
  { renewals }: CustomerTexts,
  {
    method,
    onPick,
    usable,
  }: {
    readonly usable: Array.NonEmptyReadonlyArray<PayMethodView>;
    /** The one that is charged, if it is one of them. */
    readonly method: PayMethodView | null;
    readonly onPick: (way: Way) => M;
  },
) =>
  SelectField(h, words, {
    id: h.id("way"),
    name: "way",
    label: words.messages.common.payMethods.method,
    options: [
      ...Array.map(usable, (each) => ({ value: each.id, label: methodName(each) })),
      { value: otherWay, label: renewals.form.otherWay },
    ],
    value: method?.id ?? otherWay,
    isRequired: true,
    onPick,
  });
