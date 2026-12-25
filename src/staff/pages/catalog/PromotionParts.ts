/** What a promotion takes off, for what and how long, as its list and its page say it. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { type Mood, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import type { PromotionEntry, PromotionInput, PromotionStanding } from "#domain/Promotions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Catalog = StaffTexts["catalog"];

/** The days on which it can be used. */
export const periodOf = (
  { format: { day } }: Wording,
  { promotions }: Catalog,
  { endsOn, startsOn }: Pick<PromotionEntry, "endsOn" | "startsOn">,
): string =>
  startsOn === null
    ? endsOn === null
      ? promotions.always
      : promotions.until(day(endsOn))
    : endsOn === null
      ? promotions.from(day(startsOn))
      : promotions.between(day(startsOn), day(endsOn));

/** How many payments of a service are lowered. Nothing where that goes without saying, as there is only one. */
export const lastingOf = (
  { format: { count } }: Wording,
  { promotions }: Catalog,
  { discount, domains, recurring, renewals }: Pick<PromotionEntry, "discount" | "domains" | "recurring" | "renewals">,
): string | null =>
  domains !== null || discount._tag === "FreeSetup"
    ? null
    : recurring && renewals === null
      ? promotions.everyPayment
      : promotions.payments(count(recurring ? (renewals ?? 0) + 1 : 1));

/** The domains that it is for, in few words. */
export const domainsOf = (
  { format }: Wording,
  { extensions: texts, promotions }: Catalog,
  { extensions, kinds, years }: NonNullable<PromotionInput["domains"]>,
): string =>
  Array.join(
    [
      Array.isReadonlyArrayNonEmpty(extensions)
        ? format.list(Array.map(extensions, format.host))
        : promotions.allDomains,
      ...(Array.isReadonlyArrayNonEmpty(kinds) ? [format.list(Array.map(kinds, (kind) => texts[kind]))] : []),
      ...Array.map(years, (count) => texts.years(format.count(count))),
    ],
    " · ",
  );

const moods = {
  running: "good",
  planned: "warn",
  over: "quiet",
  used_up: "quiet",
  stopped: "quiet",
} as const satisfies Record<PromotionStanding, Mood>;

export const PromotionState = <M>(h: Html.H<M>, { promotions }: Catalog, standing: PromotionStanding) =>
  Status(h, moods[standing], promotions.standing[standing]);
