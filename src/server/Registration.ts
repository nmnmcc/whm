/**
 * Registers domains at their registrars, transfers and renews them, and keeps
 * their records up to date.
 *
 * Registrations and renewals cost the operator money and cannot be taken
 * back. A renewal therefore works towards a goal, the day up to which the
 * customer has paid, and first asks the registrar how far it is from that.
 */
import { and, inArray } from "drizzle-orm";
import { Array, Effect, HashSet, Option, Predicate, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { DomainJob } from "#domain/Job";
import type { RegistrarName } from "#domain/Modules";
import { inRoles, onlyRegistrant } from "#domain/Registrant";
import { extensionOf, type HostName } from "#domain/Text";
import { LiveDomainStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Failures from "./Failures.ts";
import { mailCustomer, registrar as orderWork } from "./Jobs.ts";
import * as Management from "./Management.ts";
import * as Modules from "./Modules.ts";
import { inquiry, Office } from "./Operation.ts";
import { consult, domainAt, inState, offered, perform, type Subject } from "./Registrars.ts";
import { Vault } from "./security/Vault.ts";

/** What the registrar is told of a new domain. */
const orderOf = Effect.fnUntraced(function* (domain: Domains.Domain) {
  const { settings, today } = yield* Office;
  return {
    ...Struct.pick(domain, ["name", "years"]),
    idProtection: Domains.has(domain, "idProtection"),
    contacts: inRoles(onlyRegistrant(domain.registrant), settings.domainContact),
    premium: null,
    language: null,
    nameservers: domain.nameservers.length > 0 ? domain.nameservers : settings.nameservers,
    /** When the domain will expire, as long as the registrar does not say so. */
    expiresOn: CalendarDate.addYears(today, domain.years),
  };
});

export const register = (subject: Subject) =>
  perform(subject, {
    name: "register",
    begin: orderOf,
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
        const vault = yield* Vault;
        const order = Struct.omit(yield* orderOf(domain), ["expiresOn", "language", "premium"]);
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
    begin: (domain) => Effect.succeed(domain),
    ask: (registrar, domain) =>
      Effect.gen(function* () {
        if (domain.status === "redemption") {
          yield* Effect.flatMap(offered(registrar.restore), (restore) => restore(domain.name, null));
        }
        const before = yield* registrar.find(domain.name);
        const expiresOn = before.expiresOn ?? domain.expiresOn ?? domain.nextDue;
        const years = Domains.yearsOwed(expiresOn, domain.nextDue);
        if (years <= 0) return expiresOn;
        yield* registrar.renew({ name: domain.name, years, expiresOn, premium: null });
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
    begin: ({ name }) => Effect.succeed(name),
    ask: (registrar, name) => registrar.find(name),
    record: (domain, { reason = "", status, expiresOn, nameservers }) =>
      Effect.gen(function* () {
        const { now, settings, today } = yield* Office;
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
          // Not every registrar takes more than the registrant with a transfer.
          if (Predicate.isNotNull(settings.domainContact)) yield* orderWork(domain.id, "contacts");
        }
      }),
  });

const jobs = {
  register,
  transfer,
  renew,
  sync,
  nameservers: (subject) =>
    Effect.flatMap(domainAt(subject), ({ nameservers }) =>
      Management.applyNameservers(subject, nameservers.length > 0 ? nameservers : null),
    ),
  contacts: (subject) =>
    Effect.flatMap(domainAt(subject), ({ registrant }) =>
      Management.applyContacts(subject, onlyRegistrant(registrant)),
    ),
  idProtection: Management.applyProtection,
  forwards: Management.applyForwards,
} satisfies Record<DomainJob, (subject: Subject) => unknown>;

export const run = Effect.fnUntraced(function* (subject: Subject, job: DomainJob) {
  yield* jobs[job](subject);
});

/** What the registrar knows of a domain at this moment, which whoever has it may always know. */
export const information = (subject: Subject) =>
  consult(subject, inState("sync"), (registrar, { name }) => registrar.find(name));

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
      Array.map(({ name, isAvailable, premium }): Availability => ({
        name,
        status: isAvailable ? (premium === null ? "available" : "premium") : "taken",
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
            inArray(domains.status, ["pending", "pending_transfer", ...LiveDomainStatus.literals]),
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
