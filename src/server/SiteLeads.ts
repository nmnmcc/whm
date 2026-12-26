/**
 * Leads domains on to websites that their customers have here, once they are there: one that is registered or comes from
 * another registrar may take days for that. So where it goes on to is written down with its order until then.
 */
import { eq } from "drizzle-orm";
import { Array, Effect, Predicate } from "effect";

import type { DomainId, ServiceId } from "#domain/Ids";
import type { RegistrarName } from "#domain/Modules";
import type { SiteLead } from "#domain/SiteLeads";
import { namesAt } from "#domain/SiteMail";
import type { HostName } from "#domain/Text";
import { type DomainExtra, isRunningService } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import { registrar as orderWork } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Management from "./Management.ts";
import { Account, inquiry, ofAccount, operation } from "./Operation.ts";
import { isWebsite } from "./OwnServices.ts";
import { redirectsAt } from "./Pricing.ts";
import * as Reach from "./Reach.ts";
import type { Subject } from "./Registrars.ts";
import * as SiteMail from "./SiteMail.ts";

const { siteLeads } = tables;

/** The domain of a website of the account, as long as that runs. Of others nobody learns whether they are there. */
const siteOf = Effect.fnUntraced(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const isReached = yield* Reach.ofServices;
  const service = yield* read.query.services.findFirst({
    columns: { domain: true, status: true },
    where: { id, customerId: customer.id, RAW: (one) => given(isReached(one)) },
    with: { product: { columns: { kind: true } } },
  });
  return service !== undefined &&
    Predicate.isNotNull(service.domain) &&
    isRunningService(service.status) &&
    isWebsite(service)
    ? service.domain
    : yield* refuse("service_not_active");
});

/** A domain that is ordered, with what it has beside its name. */
interface OrderedDomain {
  readonly id: DomainId;
  readonly name: HostName;
  readonly registrar: RegistrarName | null;
  readonly extras: ReadonlyArray<DomainExtra>;
}

/** Writes down where a domain goes on to that is just being ordered. */
export const order = Effect.fn("SiteLeads.order")(function* (
  { extras, id, name, registrar }: OrderedDomain,
  { mail, serviceId, web }: SiteLead,
) {
  const writer = yield* Writer;
  // Whoever is sent on to where they are never arrives.
  if ((yield* siteOf(serviceId)) === name) return yield* refuse("domain_of_website");
  const isLacking =
    (Predicate.isNotNull(web) && !Array.contains(extras, "records")) || (mail && !Array.contains(extras, "forwards"));
  if (isLacking) return yield* refuse("domain_extra_missing");
  if (Predicate.isNotNull(web) && !(yield* redirectsAt(registrar))) return yield* refuse("module_unavailable");
  return yield* writer.insert(siteLeads).values({ domainId: id, serviceId, web, mail });
});

/** Where a domain goes on to that was ordered for that and is not there yet, as long as the website runs. */
export const awaited = Effect.fn("SiteLeads.awaited")(function* (domainId: DomainId) {
  const { read } = yield* Database;
  const lead = yield* read.query.siteLeads.findFirst({ where: { domainId } });
  if (lead === undefined) return null;
  return yield* siteOf(lead.serviceId).pipe(
    Effect.map((site) => ({ ...lead, site })),
    Effect.catchTag("Refused", () => Effect.succeed(null)),
  );
});

/** Whether a domain was ordered for that. */
export const isOrdered = Effect.fn("SiteLeads.isOrdered")(function* (domainId: DomainId) {
  const { read } = yield* Database;
  return Predicate.isNotUndefined(
    yield* read.query.siteLeads.findFirst({ columns: { domainId: true }, where: { domainId } }),
  );
});

/** Has a domain go on that has just come, if it was ordered for that. */
export const begin = (domainId: DomainId) => Effect.when(orderWork(domainId, "leads"), isOrdered(domainId));

/** Leads a domain on as it was ordered. Nothing becomes of that if the website does not run any more. */
export const follow = Effect.fn("SiteLeads.follow")(function* (subject: Subject) {
  const lead = yield* inquiry(ofAccount(subject.customerId)(awaited(subject.id)));
  if (Predicate.isNotNull(lead)) {
    const { mail, serviceId, site, web } = lead;
    // One that was transferred may still use the name servers that it had before.
    const { isServed } = yield* Predicate.isNull(web) ? Management.forwards(subject) : Management.records(subject);
    if (!isServed) yield* Management.applyNameservers(subject, null);
    if (Predicate.isNotNull(web)) yield* Management.sendOn(subject, site, web);
    if (mail) {
      const names = yield* SiteMail.view({ customerId: subject.customerId, id: serviceId }).pipe(
        Effect.map((told) => namesAt(site, told)),
        // A website without mail has nobody to whom it could go.
        Effect.catchTag("Refused", () => Effect.succeed([])),
      );
      yield* Management.passOn(subject, site, names);
    }
  }
  yield* operation(Writer.use((writer) => writer.delete(siteLeads).where(eq(siteLeads.domainId, subject.id))));
});
