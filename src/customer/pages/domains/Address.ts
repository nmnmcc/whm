/** The addresses of the pages about a domain, which is known by its name there. */
import type { Schema } from "effect";
import { Router } from "effect/ui";

import type { OwnDomainPart } from "#domain/OwnDomains";
import type { HostName } from "#domain/Text";

import { CustomerRoute } from "../../routes.ts";

export const DomainRoute = CustomerRoute.subset(["Domain", "DomainPart", "DomainServers", "DomainHosts"]);

export type PartSearch = Schema.Schema.Type<typeof CustomerRoute.cases.DomainPart>["search"];

export const hrefOf = (name: HostName, part?: OwnDomainPart, search: PartSearch = {}): string =>
  part === undefined
    ? CustomerRoute.Domain.href({ params: { name } })
    : CustomerRoute.DomainPart.href({ params: { name, part }, search });

const { DomainPart: address } = Router.navigable(CustomerRoute);

/** Goes to one of them, such as back to a list from the form in front of it. */
export const visit = (name: HostName, part: OwnDomainPart) => address.push({ params: { name, part } });
