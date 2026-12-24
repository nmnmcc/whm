/** What the lines of invoices are about, as far as records of wsctl say it. */
import { Array } from "effect";

import type { CustomerId } from "#domain/Ids";
import { type Purchase, purchasesOf } from "#domain/Purchases";
import type { DomainName } from "#domain/Reference";

import { ofService, serviceName } from "./Reference.ts";

/** A service or a domain with whose it is now, as it can have been given to somebody else since. */
export const ofOwnService = { ...ofService, columns: { ...ofService.columns, customerId: true } } as const;
export const ofOwnDomain = { columns: { id: true, name: true, customerId: true } } as const;

/** What a list reads of the lines of an invoice to name what they are about. */
export const ofPurchase = {
  columns: { description: true },
  where: { standing: "billed" },
  orderBy: { id: "asc" },
  with: {
    service: ofOwnService,
    upgrade: { columns: { id: true }, with: { service: ofOwnService } },
    meter: { columns: { id: true }, with: { service: ofOwnService } },
    domain: ofOwnDomain,
    domainExtra: { columns: { id: true }, with: { domain: ofOwnDomain } },
  },
} as const;

type Service = Parameters<typeof serviceName>[0];
type Domain = typeof DomainName.Type;
interface Owned {
  readonly customerId: CustomerId;
}

interface Line {
  readonly description: string;
  readonly service: (Service & Owned) | null;
  readonly upgrade: { readonly service: Service & Owned } | null;
  readonly meter: { readonly service: Service & Owned } | null;
  readonly domain: (Domain & Owned) | null;
  readonly domainExtra: { readonly domain: Domain & Owned } | null;
}

export const aboutService = (service: Service): Purchase => ({ _tag: "Service", ...serviceName(service) });
export const aboutDomain = ({ id, name }: Domain): Purchase => ({ _tag: "Domain", id, name });

const purchaseOf =
  (customerId: CustomerId) =>
  ({ description, domain, domainExtra, meter, service, upgrade }: Line): Purchase => {
    const ofLine = service ?? upgrade?.service ?? meter?.service;
    if (ofLine?.customerId === customerId) return aboutService(ofLine);
    const named = domain ?? domainExtra?.domain;
    return named?.customerId === customerId ? aboutDomain(named) : { _tag: "Words", text: description };
  };

/** What some lines of a customer are about, after what is known already. What is no longer theirs is told as the line has it. */
export const purchasesIn = (customerId: CustomerId, lines: ReadonlyArray<Line>, known: ReadonlyArray<Purchase> = []) =>
  purchasesOf([...known, ...Array.map(lines, purchaseOf(customerId))]);
