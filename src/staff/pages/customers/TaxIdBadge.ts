/** What is known about the number of a customer, in a word. */
import type { Html } from "effect/ui/html";

import { Status, type Mood } from "#components/Show";
import type { TaxIdState } from "#domain/TaxId";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const moods: Readonly<Record<TaxIdState, Mood>> = { awaited: "warn", confirmed: "good", unknown: "bad" };

export const TaxIdBadge = <M>(h: Html.H<M>, { customers }: StaffTexts, state: TaxIdState) =>
  Status(h, moods[state], customers.taxIds.state[state]);
