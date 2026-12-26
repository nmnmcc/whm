/** What the pages about a domain ask for. */
import { UiHttpApi } from "effect/ui";

import { outside, queries } from "../../Client.ts";

export class GetDomain extends UiHttpApi.QueryService<GetDomain>()("customer/GetDomain", {
  ...queries,
  group: "domains",
  endpoint: "named",
}) {}

/** Those of the account, the newest first, with what can be done with several at once. */
export class ListDomains extends UiHttpApi.QueryService<ListDomains>()("customer/ListDomains", {
  ...queries,
  group: "domains",
  endpoint: "list",
}) {}

/** Where it leads, and the certificate of its website. */
export class GetDomainLook extends UiHttpApi.QueryService<GetDomainLook>()("customer/GetDomainLook", {
  ...queries,
  group: "domains",
  endpoint: "look",
}) {}

/** What it can still get, and for how much. */
export class ListExtraOffers extends UiHttpApi.QueryService<ListExtraOffers>()("customer/ListExtraOffers", {
  ...queries,
  group: "domains",
  endpoint: "extras",
}) {}

// What its registrar says of it. That may be slow, or not answer at all.
export class GetInformation extends UiHttpApi.QueryService<GetInformation>()("customer/GetInformation", {
  ...outside,
  group: "domains",
  endpoint: "information",
}) {}
export class GetVerification extends UiHttpApi.QueryService<GetVerification>()("customer/GetVerification", {
  ...outside,
  group: "domains",
  endpoint: "verification",
}) {}
export class GetRecords extends UiHttpApi.QueryService<GetRecords>()("customer/GetRecords", {
  ...outside,
  group: "domains",
  endpoint: "records",
}) {}
export class GetForwards extends UiHttpApi.QueryService<GetForwards>()("customer/GetForwards", {
  ...outside,
  group: "domains",
  endpoint: "forwards",
}) {}
