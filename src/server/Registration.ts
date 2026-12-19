/**
 * What is done to a domain at its registrar, in the same three steps as at a
 * panel (see `Provisioning.ts`).
 *
 * Registrations and renewals cost the operator money and cannot be taken
 * back. A renewal therefore works towards a goal, the day up to which the
 * customer has paid, and first asks the registrar how far it is from that.
 */
import { and, inArray } from "drizzle-orm";
import { Array, Effect, HashSet, Option, pipe, Predicate, Result, Schema, Struct } from "effect";

import type { DomainAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import { Nameservers } from "#domain/Cart";
import type { CustomerId, DomainId } from "#domain/Ids";
import type { HostName } from "#domain/Text";
import { isLiveDomain } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import { mailCustomer } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
import type { Registrar } from "./modules/Registrar.ts";
import { auditAccount, inquiry, ofAccount, Office, operation, withAccount } from "./Operation.ts";
import { extensionOf } from "./Pricing.ts";
import { Vault } from "./security/Vault.ts";

/** A domain and whose it is. One that belongs to someone else is not found. */
export interface Subject {
  readonly customerId: CustomerId;
  readonly id: DomainId;
}

/** The registrar of a domain. Without one staff do what is to be done. */
const registrarOf = ({ registrar }: Domains.Domain) =>
  Predicate.isNull(registrar)
    ? refuse("module_unavailable")
    : Effect.map(Modules.registrar(registrar), (opened) => ({ name: registrar, opened }));

interface Action<P, A, E1, R1, E2, R2> {
  readonly name: DomainAction;
  /** Refuses what the state of the domain does not allow, and collects what the registrar is told. */
  readonly begin: (domain: Domains.Domain) => Effect.Effect<P, E1, R1>;
  readonly ask: (registrar: Registrar, prepared: P) => Effect.Effect<A, ModuleError>;
  /** Records the answer. The domain may have changed since the action began. */
  readonly record: (domain: Domains.Domain, answer: A) => Effect.Effect<unknown, E2, R2>;
}

const perform = <P, A, E1, R1, E2, R2>(
  { customerId, id }: Subject,
  { name, begin, ask, record }: Action<P, A, E1, R1, E2, R2>,
) =>
  Effect.gen(function* () {
    const { domain, prepared } = yield* inquiry(
      ofAccount(customerId)(
        Effect.gen(function* () {
          const found = yield* Domains.domainOf(id);
          return { domain: found, prepared: yield* begin(found) };
        }),
      ),
    );
    const registrar = yield* registrarOf(domain);
    const answer = yield* ask(registrar.opened, prepared).pipe(Modules.logged(registrar.name, name, domain.name));
    yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          yield* record(yield* Domains.domainFrom(id), answer);
          if (name !== "sync") yield* auditAccount({ _tag: "DomainActed", ...Domains.reference(domain), action: name });
        }),
      ),
    );
    return answer;
  }).pipe(exclusively(`domain:${id}`), Effect.withSpan(`Registration.${name}`));

const allow = (isAllowed: boolean) => (isAllowed ? Effect.void : refuse("domain_not_in_state"));

/** What the registrar is told of a new domain. */
const orderOf = Effect.fnUntraced(function* (domain: Domains.Domain) {
  const { settings, today } = yield* Office;
  return {
    ...Struct.pick(domain, ["name", "years", "registrant", "idProtection"]),
    nameservers: domain.nameservers.length > 0 ? domain.nameservers : settings.nameservers,
    /** When the domain will expire, as long as the registrar does not say so. */
    expiresOn: CalendarDate.addMonths(today, 12 * domain.years, CalendarDate.dayOfMonth(today)),
  };
});

export const register = (subject: Subject) =>
  perform(subject, {
    name: "register",
    begin: (domain) =>
      allow(domain.status === "pending" && domain.kind === "register").pipe(Effect.andThen(orderOf(domain))),
    ask: (registrar, { expiresOn, ...order }) =>
      Effect.gen(function* () {
        yield* registrar.register(order);
        // The domain is registered now, whether or not this answers.
        const found = yield* Effect.option(registrar.find(order.name));
        return {
          nameservers: order.nameservers,
          expiresOn: Option.match(found, { onNone: () => expiresOn, onSome: (known) => known.expiresOn ?? expiresOn }),
        };
      }),
    record: (domain, { nameservers, expiresOn }) =>
      Effect.gen(function* () {
        const { today } = yield* Office;
        yield* Domains.update(domain.id, {
          ...Domains.expiring(domain, expiresOn),
          status: "active",
          registeredOn: today,
          nameservers,
        });
        yield* mailCustomer(domain.customerId, { _tag: "DomainRegistered", domainId: domain.id });
      }),
  });

/** Asks for a domain that is at another registrar. It arrives days later, which the daily work notices. */
export const transfer = (subject: Subject) =>
  perform(subject, {
    name: "transfer",
    begin: (domain) =>
      Effect.gen(function* () {
        yield* allow(domain.status === "pending" && domain.kind === "transfer");
        const vault = yield* Vault;
        const { expiresOn: _, ...order } = yield* orderOf(domain);
        const { authCode } = domain;
        return { ...order, authCode: authCode === null ? null : yield* vault.open("authCode", authCode) };
      }),
    ask: (registrar, order) => registrar.transfer(order),
    record: ({ id }) => Domains.update(id, { status: "pending_transfer" }),
  });

/** Renews a domain for the years that are paid for and that it does not have yet. */
export const renew = (subject: Subject) =>
  perform(subject, {
    name: "renew",
    begin: (domain) => Effect.as(allow(Domains.awaitsRenewal(domain)), domain),
    ask: (registrar, domain) =>
      Effect.gen(function* () {
        const before = yield* registrar.find(domain.name);
        const expiresOn = before.expiresOn ?? domain.expiresOn ?? domain.nextDue;
        const years = Domains.yearsOwed(expiresOn, domain.nextDue);
        if (years <= 0) return expiresOn;
        yield* registrar.renew(domain.name, years, expiresOn);
        const after = yield* Effect.option(registrar.find(domain.name));
        const computed = CalendarDate.addMonths(expiresOn, 12 * years, CalendarDate.dayOfMonth(expiresOn));
        // Some registrars take a while to show the new day.
        return Option.match(after, {
          onNone: () => computed,
          onSome: (found) => CalendarDate.max(found.expiresOn ?? computed, computed),
        });
      }),
    record: (domain, expiresOn) =>
      Effect.gen(function* () {
        yield* Domains.update(domain.id, { ...Domains.expiring(domain, expiresOn), status: "active" });
        yield* mailCustomer(domain.customerId, { _tag: "DomainRenewed", domainId: domain.id });
      }),
  });

/** Brings the record of a domain up to date with its registrar. */
export const sync = (subject: Subject) =>
  perform(subject, {
    name: "sync",
    begin: (domain) =>
      Effect.as(
        allow(isLiveDomain(domain.status) || domain.status === "expired" || domain.status === "pending_transfer"),
        domain.name,
      ),
    ask: (registrar, name) => registrar.find(name),
    record: (domain, { status, expiresOn, nameservers }) =>
      Effect.gen(function* () {
        const { now, today } = yield* Office;
        yield* Domains.update(domain.id, {
          ...(Predicate.isNull(expiresOn) ? {} : Domains.expiring(domain, expiresOn)),
          ...(nameservers.length > 0 ? { nameservers } : {}),
          syncedAt: now,
        });
        if (status === "cancelled" || status === "transferred_away") yield* Domains.ended(domain, status);
        const isRunning = status === "active" && (Predicate.isNull(expiresOn) || expiresOn >= today);
        if (isRunning && domain.status !== "active") yield* Domains.update(domain.id, { status: "active" });
        if (isRunning && domain.status === "pending_transfer") {
          yield* mailCustomer(domain.customerId, { _tag: "DomainTransferred", domainId: domain.id });
        }
      }),
  });

const requireActive = (domain: Domains.Domain) =>
  isLiveDomain(domain.status) ? Effect.succeed(domain.name) : refuse("domain_not_active");

/** The name servers that a domain is led to. Registries want at least two. */
export const Delegation = Nameservers.check(Schema.isMinLength(2));

export const setNameservers = (subject: Subject, nameservers: typeof Delegation.Type) =>
  perform(subject, {
    name: "nameservers",
    begin: requireActive,
    ask: (registrar, name) => registrar.setNameservers(name, nameservers),
    record: ({ id }) => Domains.update(id, { nameservers }),
  });

/** Locks a domain against transfers to other registrars, or unlocks it. */
export const setLock = (subject: Subject, isLocked: boolean) =>
  perform(subject, {
    name: isLocked ? "lock" : "unlock",
    begin: requireActive,
    ask: (registrar, name) => registrar.setLock(name, isLocked),
    record: () => Effect.void,
  });

/** The code that lets a domain go to another registrar. Nothing if the registrar mails it to the registrant. */
export const authCode = (subject: Subject) =>
  perform(subject, {
    name: "authCode",
    begin: requireActive,
    ask: (registrar, name) => registrar.authCode(name),
    record: () => Effect.void,
  });

/** What the registrar knows of a domain at this moment. */
export const information = Effect.fn("Registration.information")(function* ({ customerId, id }: Subject) {
  const domain = yield* inquiry(ofAccount(customerId)(Domains.domainOf(id)));
  const { opened } = yield* registrarOf(domain);
  return yield* opened.find(domain.name);
});

export interface Availability {
  readonly name: HostName;
  /** `unknown` if there is no registrar to ask: staff find out when they register it. */
  readonly status: "available" | "premium" | "taken" | "unknown";
}

const askAll = (registrar: Registrar, names: ReadonlyArray<HostName>) =>
  names.length === 0
    ? Effect.succeed([])
    : Effect.map(registrar.check(names), (found) =>
        Array.map(found, ({ name, isAvailable, isPremium }): Availability => ({
          name,
          status: isAvailable ? (isPremium ? "premium" : "available") : "taken",
        })),
      );

/** Asks whether names can still be registered. Those whose extension is not sold are left out. */
export const check = Effect.fn("Registration.check")(function* (names: ReadonlyArray<HostName>) {
  const { read } = yield* Database;
  const { domains, tlds } = tables;
  const extensions = Array.getSomes(Array.map(names, extensionOf));
  const { own, sold } = yield* inquiry(
    Effect.all({
      own: read
        .select({ name: domains.name })
        .from(domains)
        .where(
          and(
            inArray(domains.name, [...names]),
            inArray(domains.status, ["pending", "pending_transfer", "active", "grace"]),
          ),
        ),
      sold: read.select({ tld: tlds.tld, registrar: tlds.registrar }).from(tlds).where(inArray(tlds.tld, extensions)),
    }),
  );
  const taken = HashSet.fromIterable(Array.map(own, Struct.get("name")));
  const answers = yield* Effect.forEach(
    sold,
    Effect.fnUntraced(function* ({ tld, registrar }) {
      const [others, ours] = pipe(
        Array.filter(names, (name) => Option.contains(extensionOf(name), tld)),
        Array.partition((name) => (HashSet.has(taken, name) ? Result.fail(name) : Result.succeed(name))),
      );
      const statuses = Predicate.isNull(registrar)
        ? Array.map(others, (name): Availability => ({ name, status: "unknown" }))
        : yield* askAll(yield* Modules.registrar(registrar), others);
      return [...Array.map(ours, (name): Availability => ({ name, status: "taken" })), ...statuses];
    }),
    { concurrency: "unbounded" },
  );
  return Array.flatten(answers);
});
