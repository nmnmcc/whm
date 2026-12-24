/** What the pages about a domain have in common: the ways to each other. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Views } from "#components/Views";
import type { Wording } from "#components/Words";
import type { OwnDomainPart, OwnDomainView } from "#domain/OwnDomains";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { hrefOf } from "./Address.ts";
import { type DomainRights, partsOf } from "./Rights.ts";

export const Tabs = <M>(
  h: Html.H<M>,
  { format }: Pick<Wording, "format">,
  { domains: { parts } }: CustomerTexts,
  rights: DomainRights,
  domain: OwnDomainView,
  current?: OwnDomainPart,
) => {
  const { name } = domain;
  const there = partsOf(rights, domain);
  return (
    Array.isReadonlyArrayNonEmpty(there) &&
    Views(h, format.host(name), [
      { label: parts.overview, href: hrefOf(name), isCurrent: current === undefined },
      ...Array.map(there, (part) => ({ label: parts[part], href: hrefOf(name, part), isCurrent: current === part })),
    ])
  );
};
