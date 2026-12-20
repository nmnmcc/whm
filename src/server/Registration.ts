/**
 * What is done to a domain at its registrar, in the same three steps as at a
 * panel (see `Provisioning.ts`).
 *
 * Registrations and renewals cost the operator money and cannot be taken
 * back. A renewal therefore works towards a goal, the day up to which the
 * customer has paid, and first asks the registrar how far it is from that.
 */
import { and, inArray } from "drizzle-orm";
import { Array, Effect, HashSet, Option, Predicate, Struct } from "effect";

import type { DomainAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import type { Delegation } from "#domain/Domains";
import type { CustomerId, DomainId } from "#domain/Ids";
import type { DomainJob } from "#domain/Job";
import type { RegistrarName } from "#domain/Modules";
import { extensionOf, type HostName } from "#domain/Text";
import { isLiveDomain } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Failures from "./Failures.ts";
import { mailCustomer } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
import type { Registrar } from "./modules/Registrar.ts";
import { auditAccount, inquiry, ofAccount, Office, operation, withAccount } from "./Operation.ts";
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

const allow = (action: DomainAction, domain: Domains.Domain) =>
  Domains.isPossible(action, domain) ? Effect.void : refuse("domain_not_in_state");

/** What the registrar is told of a new domain. */
const orderOf = Effect.fnUntraced(function* (domain: Domains.Domain) {
  const { settings, today } = yield* Office;
  return {
    ...Struct.pick(domain, ["name", "years", "registrant", "idProtection"]),
    nameservers: domain.nameservers.length > 0 ? domain.nameservers : settings.nameservers,
    /** When the domain will expire, as long as the registrar does not say so. */
    expiresOn: CalendarDate.addYears(today, domain.years),
  };
});

export const register = (subject: Subject) =>
  perform(subject, {
    name: "register",
    begin: (domain) => Effect.andThen(allow("register", domain), orderOf(domain)),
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
        yield* allow("transfer", domain);
        const vault = yield* Vault;
        const { expiresOn: _, ...order } = yield* orderOf(domain);
        const { authCode } = domain;
        return { ...order, authCode: authCode === null ? null : yield* vault.open("authCode", authCode) };
      }),
    ask: (registrar, order) => registrar.transfer(order),
    record: ({ customerId, id }) =>
      Effect.andThen(
        Domains.update(id, { status: "pending_transfer" }),
        mailCustomer(customerId, { _tag: "DomainTransferBegun", domainId: id }),
      ),
  });

/** Renews a domain for the years that are paid for and that it does not have yet. */
export const renew = (subject: Subject) =>
  perform(subject, {
    name: "renew",
    begin: (domain) => Effect.as(allow("renew", domain), domain),
    ask: (registrar, domain) =>
      Effect.gen(function* () {
        const before = yield* registrar.find(domain.name);
        const expiresOn = before.expiresOn ?? domain.expiresOn ?? domain.nextDue;
        const years = Domains.yearsOwed(expiresOn, domain.nextDue);
        if (years <= 0) return expiresOn;
        yield* registrar.renew(domain.name, years, expiresOn);
        const after = yield* Effect.option(registrar.find(domain.name));
        const computed = CalendarDate.addYears(expiresOn, years);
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

/**
 * Records that a domain did not come. The customer and the staff learn why,
 * and the transfer can begin again when the reason is removed.
 */
const failedTransfer = Effect.fnUntraced(function* ({ customerId, id, name }: Domains.Domain, reason: string) {
  yield* Domains.update(id, { status: "pending" });
  const job = { _tag: "Registrar", domainId: id, work: "transfer" } as const;
  yield* Failures.record(job, name, { _tag: "Elsewhere", detail: reason });
  yield* mailCustomer(customerId, { _tag: "DomainTransferFailed", domainId: id, reason });
});

/** Brings the record of a domain up to date with its registrar. */
export const sync = (subject: Subject) =>
  perform(subject, {
    name: "sync",
    begin: (domain) => Effect.as(allow("sync", domain), domain.name),
    ask: (registrar, name) => registrar.find(name),
    record: (domain, { reason = "", status, expiresOn, nameservers }) =>
      Effect.gen(function* () {
        const { now, today } = yield* Office;
        yield* Domains.update(domain.id, {
          ...(Predicate.isNull(expiresOn) ? {} : Domains.expiring(domain, expiresOn)),
          ...(nameservers.length > 0 ? { nameservers } : {}),
          syncedAt: now,
        });
        if (status === "cancelled" && domain.status === "pending_transfer") {
          yield* failedTransfer(domain, reason);
        } else if (status === "cancelled" || status === "transferred_away") {
          yield* Domains.ended(domain, status);
        }
        const isRunning = status === "active" && (Predicate.isNull(expiresOn) || expiresOn >= today);
        if (isRunning && domain.status !== "active") yield* Domains.update(domain.id, { status: "active" });
        if (isRunning && domain.status === "pending_transfer") {
          yield* mailCustomer(domain.customerId, { _tag: "DomainTransferred", domainId: domain.id });
        }
      }),
  });

const jobs = { register, transfer, renew, sync } satisfies Record<DomainJob, (subject: Subject) => unknown>;

export const run = Effect.fnUntraced(function* (subject: Subject, job: DomainJob) {
  yield* jobs[job](subject);
});

const requireActive = (domain: Domains.Domain) =>
  isLiveDomain(domain.status) ? Effect.succeed(domain.name) : refuse("domain_not_active");

export const setNameservers = (subject: Subject, nameservers: Delegation) =>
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
  const domain = yield* inquiry(
    ofAccount(customerId)(Effect.tap(Domains.domainOf(id), (found) => allow("sync", found))),
  );
  const { opened } = yield* registrarOf(domain);
  return yield* opened.find(domain.name);
});

export interface Availability {
  readonly name: HostName;
  /** `unknown` if there is no registrar to ask: staff find out when they register it. */
  readonly status: "available" | "premium" | "taken" | "unknown";
}

const all = (status: Availability["status"], names: ReadonlyArray<HostName>) =>
  Array.map(names, (name): Availability => ({ name, status }));

/** Asks a registrar about names. If it does not answer, the others still do. */
const ask = (registrar: RegistrarName, names: ReadonlyArray<HostName>) =>
  Effect.flatMap(Modules.registrar(registrar), (opened) => opened.check(names)).pipe(
    Effect.map(
      Array.map(({ name, isAvailable, isPremium }): Availability => ({
        name,
        status: isAvailable ? (isPremium ? "premium" : "available") : "taken",
      })),
    ),
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("A registrar did not tell which names are free.", registrar, error),
        all("unknown", names),
      ),
    ),
  );

/**
 * Asks whether names can still be registered. Those whose extension is not
 * sold are left out, unless someone has such a domain here already.
 */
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
  const open = Array.filter(names, (name) => !HashSet.has(taken, name));
  const registrars = Array.dedupe(Array.map(sold, Struct.get("registrar")));
  // Each registrar is asked once, about all the names that it would register.
  const answers = yield* Effect.forEach(
    registrars,
    (registrar) => {
      const theirs = Array.filter(sold, (one) => one.registrar === registrar);
      const wanted = Array.filter(open, (name) =>
        Array.some(theirs, ({ tld }) => Option.contains(extensionOf(name), tld)),
      );
      return Predicate.isNull(registrar) || wanted.length === 0
        ? Effect.succeed(all("unknown", wanted))
        : ask(registrar, wanted);
    },
    { concurrency: "unbounded" },
  );
  const ours = Array.filter(names, (name) => HashSet.has(taken, name));
  return [...all("taken", ours), ...Array.flatten(answers)];
});
