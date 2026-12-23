/** What the pages about a domain ask for. */
import { UiHttpApi } from "effect/ui";

import { outside, queries } from "../../Client.ts";

export class GetDomain extends UiHttpApi.QueryService<GetDomain>()("customer/GetDomain", {
  ...queries,
  group: "domains",
  endpoint: "get",
}) {}

/** What its registrar says of it. That may be slow, or not answer at all. */
export class GetInformation extends UiHttpApi.QueryService<GetInformation>()("customer/GetInformation", {
  ...outside,
  group: "domains",
  endpoint: "information",
}) {}

/** Where it leads, and the certificate of its website. */
export class GetDomainLook extends UiHttpApi.QueryService<GetDomainLook>()("customer/GetDomainLook", {
  ...queries,
  group: "domains",
  endpoint: "look",
}) {}
