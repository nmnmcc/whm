/** What the pages about a service have in common: what it is called, and the ways to the others. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Views } from "#components/Views";
import type { Wording } from "#components/Words";
import type { OwnServiceView, ServicePart } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { counted } from "#localization/Counted";

import { hrefOf } from "./Address.ts";
import { partsOf, type ServiceRights } from "./Rights.ts";

type Named = Pick<OwnServiceView, "domain" | "product" | "quantity">;

/** Its plan, with how many of it there are. */
export const planOf = (words: Wording, { product, quantity }: Named): string =>
  counted(words, words.translate(product), quantity);

/** A service that has a domain is called by it, as its customer knows it by that. */
export const titleOf = (words: Wording, service: Named): string =>
  service.domain === null ? planOf(words, service) : words.format.host(service.domain);

/** The ways to the pages about it. One of its parts that is not in the row leads to its first page. */
export const Tabs = <M>(
  h: Html.H<M>,
  words: Wording,
  { services: { parts } }: CustomerTexts,
  rights: ServiceRights,
  service: OwnServiceView,
  current?: ServicePart,
) => {
  const there = Array.filter(partsOf(rights, service), (part) => part !== "cancel");
  return (
    Array.isReadonlyArrayNonEmpty(there) &&
    Views(h, titleOf(words, service), [
      { label: parts.overview, href: hrefOf(service), isCurrent: current === undefined },
      ...Array.map(there, (part) => ({ label: parts[part], href: hrefOf(service, part), isCurrent: current === part })),
    ])
  );
};
