/** How much more or less a figure is than it was before. It is said in words, which the arrow only repeats. */
import { Icon } from "@nmnmcc/material/Icon";
import { Option } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import * as Rate from "#domain/Rate";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** The difference as a share of what it was. Nothing can be said if there was nothing. */
export const changeOf = (
  now: number,
  before: number,
): Option.Option<{ readonly isMore: boolean; readonly share: Rate.Rate }> =>
  before === 0 || now === before
    ? Option.none()
    : Option.some({
        isMore: now > before,
        // In whole percent.
        share: Rate.Rate.make(Math.round(Math.abs((now - before) / before) * 100) * (Rate.whole / 100)),
      });

export const Change = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { reports: { change: own } }: StaffTexts,
  { before, now }: { readonly now: number; readonly before: number },
) =>
  h.span.class("change faint").children(
    ...Option.match(changeOf(now, before), {
      onNone: () => [Icon(h, "trending_flat"), now === before ? own.same : own.fromNothing],
      onSome: ({ isMore, share }) => [
        Icon(h, isMore ? "trending_up" : "trending_down"),
        isMore ? own.more(format.rate(share)) : own.less(format.rate(share)),
      ],
    }),
  );
