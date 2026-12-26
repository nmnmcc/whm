/** The addresses of the pages about a service. A website is known by its domain there, and anything else by its ID. */
import type { Schema } from "effect";
import { Router } from "effect/ui";

import type { OwnServiceEntry, ServicePart } from "#domain/Services";

import { CustomerRoute } from "../../routes.ts";

export const ServiceRoute = CustomerRoute.subset(["Site", "SitePart", "Service", "ServicePart"]);

type Addressed = Pick<OwnServiceEntry, "id" | "site">;
type Search = Schema.Schema.Type<typeof CustomerRoute.cases.ServicePart>["search"];

export const hrefOf = ({ id, site }: Addressed, part?: ServicePart, search: Search = {}): string =>
  site === null
    ? part === undefined
      ? CustomerRoute.Service.href({ params: { id } })
      : CustomerRoute.ServicePart.href({ params: { id, part }, search })
    : part === undefined
      ? CustomerRoute.Site.href({ params: { domain: site } })
      : CustomerRoute.SitePart.href({ params: { domain: site, part }, search });

type Deeds = Schema.Schema.Type<typeof CustomerRoute.cases.Service>["search"];

/** The page of a machine with something in front of it. */
export const deedOf = ({ id }: Pick<Addressed, "id">, search: Deeds): string =>
  CustomerRoute.Service.href({ params: { id }, search });

const pages = Router.navigable(CustomerRoute);

/** Goes to one of them. */
export const visit = ({ id, site }: Addressed, part?: ServicePart) =>
  site === null
    ? part === undefined
      ? pages.Service.push({ params: { id } })
      : pages.ServicePart.push({ params: { id, part } })
    : part === undefined
      ? pages.Site.push({ params: { domain: site } })
      : pages.SitePart.push({ params: { domain: site, part } });
