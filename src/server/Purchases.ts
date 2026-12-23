/** What the lines of invoices are about, as far as records of wsctl say it. */
import { Array, Predicate } from "effect";

import { type Purchase, purchasesOf } from "#domain/Purchases";
import type { DomainName } from "#domain/Reference";

import { ofService, serviceName } from "./Reference.ts";

const ofDomain = { columns: { id: true, name: true } } as const;

/** What a list reads of the lines of an invoice to name what they are about. */
export const ofPurchase = {
  columns: { description: true },
  where: { standing: "billed" },
  orderBy: { id: "asc" },
  with: {
    service: ofService,
    upgrade: { columns: { id: true }, with: { service: ofService } },
    meter: { columns: { id: true }, with: { service: ofService } },
    domain: ofDomain,
    domainExtra: { columns: { id: true }, with: { domain: ofDomain } },
  },
} as const;

type Service = Parameters<typeof serviceName>[0];
type Domain = typeof DomainName.Type;

interface Line {
  readonly description: string;
  readonly service: Service | null;
  readonly upgrade: { readonly service: Service } | null;
  readonly meter: { readonly service: Service } | null;
  readonly domain: Domain | null;
  readonly domainExtra: { readonly domain: Domain } | null;
}

export const aboutService = (service: Service): Purchase => ({ _tag: "Service", ...serviceName(service) });
export const aboutDomain = (domain: Domain): Purchase => ({ _tag: "Domain", ...domain });

const purchaseOf = ({ description, domain, domainExtra, meter, service, upgrade }: Line): Purchase => {
  const ofLine = service ?? upgrade?.service ?? meter?.service;
  if (Predicate.isNotNullish(ofLine)) return aboutService(ofLine);
  const named = domain ?? domainExtra?.domain;
  return Predicate.isNotNullish(named) ? aboutDomain(named) : { _tag: "Words", text: description };
};

/** What some lines are about, after what is known already. */
export const purchasesIn = (lines: ReadonlyArray<Line>, known: ReadonlyArray<Purchase> = []) =>
  purchasesOf([...known, ...Array.map(lines, purchaseOf)]);
