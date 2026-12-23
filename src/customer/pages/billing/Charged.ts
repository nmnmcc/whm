/** The payment method that is charged by itself on a day. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { hasEnded, type KeptMethod } from "#domain/Payments";

/** What its holder calls it. */
export const methodName = ({ label, name }: Pick<KeptMethod, "label" | "name">): string => (name === "" ? label : name);

/** A card that ends before the day fails on it, which its holder should know now. */
export const Charged = <M>(h: Html.H<M>, { messages: { common } }: Wording, method: KeptMethod, day: CalendarDate) =>
  hasEnded(method, day)
    ? h.span.children(methodName(method), " ", Status(h, "bad", common.payMethods.expired))
    : methodName(method);
