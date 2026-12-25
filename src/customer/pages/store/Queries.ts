/** What the pages of the store ask for. */
import { UiHttpApi } from "effect/ui";

import type { Reading } from "#domain/Site";
import type { ListLook, Look } from "#domain/Store";

import { outside, queries } from "../../Client.ts";

const from = { ...queries, group: "store" } as const;

export class ShowFront extends UiHttpApi.QueryService<ShowFront>()("customer/ShowFront", {
  ...from,
  endpoint: "front",
}) {}
export class ShowSection extends UiHttpApi.QueryService<ShowSection>()("customer/ShowSection", {
  ...from,
  endpoint: "section",
}) {}
export class ShowProduct extends UiHttpApi.QueryService<ShowProduct>()("customer/ShowProduct", {
  ...from,
  endpoint: "product",
}) {}
export class ListExtensions extends UiHttpApi.QueryService<ListExtensions>()("customer/ListExtensions", {
  ...from,
  endpoint: "extensions",
}) {}
export class FindDomains extends UiHttpApi.QueryService<FindDomains>()("customer/FindDomains", {
  ...outside,
  group: "store",
  endpoint: "findDomains",
}) {}
export class SuggestDomains extends UiHttpApi.QueryService<SuggestDomains>()("customer/SuggestDomains", {
  ...outside,
  group: "store",
  endpoint: "suggestDomains",
}) {}
export class LookUpDomain extends UiHttpApi.QueryService<LookUpDomain>()("customer/LookUpDomain", {
  ...outside,
  group: "store",
  endpoint: "whois",
}) {}
export class QuoteCart extends UiHttpApi.QueryService<QuoteCart>()("customer/QuoteCart", {
  ...from,
  endpoint: "quote",
}) {}

/** How the reader of a page looks at the store. */
export const lookOf = ({ country, currency, language }: Reading): Look => ({
  language,
  ...(country === null ? {} : { country }),
  ...(currency === null ? {} : { currency }),
});

/** The same for a list of prices. */
export const listLookOf = (reading: Reading): ListLook => ({
  ...lookOf(reading),
  ...(reading.prices === null ? {} : { prices: reading.prices }),
});
