/**
 * Registers domains at their registrars, transfers and renews them, and keeps
 * their records up to date.
 *
 * Registrations and renewals cost the operator money and cannot be taken
 * back. A renewal therefore works towards a goal, the day up to which the
 * customer has paid, and first asks the registrar how far it is from that.
 */
import { and, asc, inArray } from "drizzle-orm";
import {
  Array,
  DateTime,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Option,
  pipe,
  Predicate,
  Result,
  Schema,
  Stream,
  Struct,
} from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { PremiumCosts } from "#domain/Costs";
import { type Ideas, inTurns, namesNear, type WantedDomain } from "#domain/DomainIdeas";
import type { DomainFacts, Information } from "#domain/Domains";
import type { DomainJob } from "#domain/Job";
import type { RegistrarName } from "#domain/Modules";
import { inRoles, onlyRegistrant } from "#domain/Registrant";
import { type Extension, extensionOf, type HostName } from "#domain/Text";
import type { HandWork } from "#domain/Todos";
import { ComingDomainStatus, isComingDomain, LiveDomainStatus } from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as DomainWork from "./DomainWork.ts";
import * as Failures from "./Failures.ts";
import * as Findings from "./Findings.ts";
import { mailCustomer, registrar as orderWork } from "./Jobs.ts";
import * as Management from "./Management.ts";
import * as Modules from "./Modules.ts";
import { isRefusal, ModuleError, refused } from "./modules/ModuleError.ts";
import type { Premium } from "./modules/Registrar.ts";
import { inquiry, Office, operation } from "./Operation.ts";
import { registrarOf } from "./plugins/Registry.ts";
import * as Premiums from "./Premiums.ts";
import { allow, consult, domainAt, inState, offered, perform, type Subject } from "./Registrars.ts";
import * as RegistryFields from "./RegistryFields.ts";
import { Vault } from "./security/Vault.ts";
import * as SiteLeads from "./SiteLeads.ts";
import * as Whois from "./Whois.ts";

/** What the registrar is told of a new domain. */
const orderOf = Effect.fnUntraced(function* (domain: Domains.Domain) {
  const { settings, today } = yield* Office;
  return {
    ...Struct.pick(domain, ["name", "years"]),
    idProtection: Domains.has(domain, "idProtection"),
    contacts: inRoles(onlyRegistrant(domain.registrant), settings.domainContact),
    premium: domain.premium?.register ?? null,
    language: domain.language,
    // It was asked when the domain was ordered, but another registrar may do it now.
    fields: (yield* RegistryFields.answeredAt(domain, domain.registryValues, {})).values,
    // Only the registrar itself leads a domain on to a website.
    nameservers: (yield* SiteLeads.isOrdered(domain.id))
      ? []
      : domain.nameservers.length > 0
        ? domain.nameservers
        : settings.nameservers,
    /** When the domain will expire, as long as the registrar does not say so. */
    expiresOn: CalendarDate.addYears(today, domain.years),
  };
});

const isGone = (status: Information["status"]): boolean => status === "cancelled" || status === "transferred_away";

/**
 * Orders a domain only if its registrar does not have it yet. What is there
 * already may be the operator's own, or somebody else's who once had it here,
 * and whoever orders the transfer of its name would get it without its code.
 * An answer may get lost, so it is written down first that the order goes out:
 * a domain that a repeated attempt finds is then the one that was ordered.
 */
const ordering = Effect.fnUntraced(function* <A, E, R>(
  subject: Subject,
  action: "register" | "transfer",
  order: Effect.Effect<A, E, R>,
) {
  const note = (orderedFrom: RegistrarName | null) =>
    operation(Domains.withOwnerOf(subject.id)(Domains.update(subject.id, { orderedFrom })));
  const { name, orderedFrom, registrar } = yield* domainAt(subject);
  if (Predicate.isNull(orderedFrom) || orderedFrom !== registrar) {
    const isThere = yield* consult(subject, "find", allow(action), (opened) =>
      opened.find(name).pipe(
        Effect.map(({ status }) => !isGone(status)),
        Effect.catchIf(isRefusal, () => Effect.succeed(false)),
      ),
    );
    if (isThere) {
      return yield* refused(
        "The account at the registrar has this domain already, and it was not ordered here. Make sure whose it is.",
      );
    }
    yield* note(registrar);
  }
  // Whatever else fails, nothing is on its way.
  const isOpen = (error: E) => Schema.is(ModuleError)(error) && error.reason === "Unreachable";
  return yield* Effect.tapError(order, (error) => (isOpen(error) ? Effect.void : note(null)));
});

const registering = (subject: Subject) =>
  perform(subject, {
    name: "register",
    begin: orderOf,
    ask: (registrar, { expiresOn, ...order }) =>
      Effect.gen(function* () {
        const status = yield* registrar.register(order);
        // The domain is ordered now, whether or not this answers.
        const found = yield* Effect.option(registrar.find(order.name));
        return Option.match(found, {
          onNone: () => ({ status, expiresOn, nameservers: order.nameservers }),
          onSome: (known) => ({
            status: known.status === "pending_registration" ? known.status : status,
            expiresOn: known.expiresOn ?? expiresOn,
            // Without any of its own the domain leads to those of the registrar.
            nameservers: known.nameservers.length > 0 ? known.nameservers : order.nameservers,
          }),
        });
      }),
    record: (domain, { expiresOn, nameservers, status }) =>
      Effect.gen(function* () {
        const { today } = yield* Office;
        const isThere = status === "active";
        yield* Domains.update(domain.id, {
          ...(isThere ? Domains.expiring(domain, expiresOn) : {}),
          status,
          orderedFrom: null,
          registeredOn: today,
          nameservers,
        });
        yield* Failures.settleRegistration(domain.id);
        if (isThere) {
          yield* mailCustomer(domain.customerId, { _tag: "DomainRegistered", domainId: domain.id });
          yield* SiteLeads.begin(domain.id);
        }
      }),
  });

export const register = (subject: Subject) => ordering(subject, "register", registering(subject));

const transferring = (subject: Subject) =>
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
      Effect.gen(function* () {
        yield* Domains.update(id, { status: "pending_transfer", orderedFrom: null, transferFailure: null });
        yield* Failures.settleRegistration(id);
        yield* mailCustomer(customerId, { _tag: "DomainTransferBegun", domainId: id });
      }),
  });

/** Asks for a domain that is at another registrar. It arrives days later, which the daily work notices. */
export const transfer = (subject: Subject) => ordering(subject, "transfer", transferring(subject));

/** Renews a domain for the years that are paid for and that it does not have yet. */
export const renew = (subject: Subject) =>
  perform(subject, {
    name: "renew",
    begin: (domain) => Effect.succeed(domain),
    ask: (registrar, domain) =>
      Effect.gen(function* () {
        const premium = domain.premium?.renew ?? null;
        if (domain.status === "redemption") {
          yield* Effect.flatMap(offered(registrar.restore), (restore) => restore(domain.name, premium));
        }
        const before = yield* registrar.find(domain.name);
        const expiresOn = before.expiresOn ?? domain.expiresOn ?? domain.nextDue;
        const years = Domains.yearsOwed(expiresOn, domain.nextDue);
        if (years <= 0) return expiresOn;
        yield* registrar.renew({ name: domain.name, years, expiresOn, premium });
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
 * Records that a domain did not come. Staff learn why, and the customer of a
 * transfer too, as most reasons are theirs to remove. Then they can begin it again.
 */
const didNotCome = Effect.fnUntraced(function* ({ customerId, id, kind, name }: Domains.Domain, reason: string) {
  yield* Domains.update(id, { status: "pending", ...(kind === "transfer" ? { transferFailure: reason } : {}) });
  yield* Failures.record({ _tag: "Registrar", domainId: id, work: kind }, name, { _tag: "Elsewhere", detail: reason });
  if (kind === "transfer") yield* mailCustomer(customerId, { _tag: "DomainTransferFailed", domainId: id, reason });
});

const hasCome = Effect.fnUntraced(function* ({ customerId, id, kind }: Domains.Domain) {
  const { settings } = yield* Office;
  yield* Domains.update(id, { status: "active" });
  yield* mailCustomer(customerId, {
    _tag: kind === "transfer" ? "DomainTransferred" : "DomainRegistered",
    domainId: id,
  });
  yield* SiteLeads.begin(id);
  // Not every registrar takes more than the registrant with a transfer.
  if (kind === "transfer" && Predicate.isNotNull(settings.domainContact)) yield* orderWork(id, "contacts");
});

/** What the record of a domain says once it follows what its registrar knows. */
const followed = (
  domain: Domains.Domain,
  { expiresOn, nameservers, status }: Information,
  today: CalendarDate.CalendarDate,
): DomainFacts => {
  const isRunning = status === "active" && (Predicate.isNull(expiresOn) || expiresOn >= today);
  const isOver = isGone(status);
  return {
    // That a domain has expired is worked out here, as its extension says what becomes of it then.
    status: isOver && isComingDomain(domain.status) ? "pending" : isRunning || isOver ? status : domain.status,
    expiresOn: expiresOn ?? domain.expiresOn,
    nameservers: nameservers.length > 0 ? nameservers : domain.nameservers,
  };
};

/** What is known of a domain that is being registered, as long as the registrar does not tell of it. */
const stillComing: Information = {
  status: "pending_registration",
  expiresOn: null,
  nameservers: [],
  isLocked: null,
};

/**
 * Brings the record of a domain up to date with its registrar. If the operator
 * wants to decide about differences, only what was waited for is taken over by
 * itself, and everything else when staff ask for it.
 */
export const sync = (subject: Subject) =>
  perform(subject, {
    name: "sync",
    begin: (domain) => Effect.succeed(domain),
    ask: (registrar, { name, status }) =>
      Effect.catchIf(
        registrar.find(name),
        (error) => isRefusal(error) && status === "pending_registration",
        () => Effect.succeed(stillComing),
      ),
    record: (domain, information) =>
      Effect.gen(function* () {
        const { now, settings, today } = yield* Office;
        const actor = yield* Actor;
        const { id, status: before } = domain;
        const isComing = isComingDomain(before);
        const isTaken = settings.followRegistrars || isComing || actor._tag !== "System";
        const found = followed(domain, information, today);
        const recorded = Struct.pick(domain, ["status", "expiresOn", "nameservers"]);
        yield* Domains.update(id, { syncedAt: now });
        yield* Findings.note(id, { recorded, found, isTaken });
        if (!isTaken) return;
        const { expiresOn, nameservers, status } = found;
        yield* Domains.update(id, {
          ...(Predicate.isNull(expiresOn) ? {} : Domains.expiring(domain, expiresOn)),
          nameservers,
        });
        if (status === before) return;
        if (status === "pending") yield* didNotCome(domain, information.reason ?? "");
        else if (status === "cancelled" || status === "transferred_away") yield* Domains.ended(domain, status);
        else if (isComing) yield* hasCome(domain);
        else yield* Domains.update(id, { status });
      }),
  });

/**
 * Has registrars asked about the domains whose turn it is. This runs all the
 * time, so it writes only if there is one: whatever is written makes the pages
 * that were kept be read anew.
 */
export const orderSyncs = operation(
  Effect.gen(function* () {
    const { read } = yield* Database;
    const writer = yield* Writer;
    const { now, settings } = yield* Office;
    const isTurn = (hours: number) => [
      { syncAskedAt: { isNull: true as const } },
      { syncAskedAt: { lte: DateTime.subtractDuration(now, Duration.hours(hours)) } },
    ];
    const asked = yield* read.query.domains.findMany({
      columns: { id: true },
      where: {
        registrar: { isNotNull: true },
        OR: [
          { status: { in: [...LiveDomainStatus.literals] }, OR: isTurn(settings.syncDomainsEvery) },
          { status: { in: [...ComingDomainStatus.literals] }, OR: isTurn(settings.syncComingEvery) },
        ],
      },
    });
    const ids = Array.map(asked, Struct.get("id"));
    if (ids.length === 0) return;
    yield* writer.update(tables.domains).set({ syncAskedAt: now }).where(inArray(tables.domains.id, ids));
    yield* Effect.forEach(ids, (id) => orderWork(id, "sync"), { discard: true });
  }),
).pipe(Effect.withSpan("Registration.orderSyncs"));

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
  agreedForwards: Management.passAgreed,
  leads: SiteLeads.follow,
} satisfies Record<DomainJob, (subject: Subject) => unknown>;

export const run = Effect.fnUntraced(function* (subject: Subject, job: DomainJob) {
  yield* jobs[job](subject);
});

/** Has the staff do by hand what no registrar does for a domain. */
export const leave = Effect.fnUntraced(function* (subject: Subject, work: HandWork) {
  const domain = yield* domainAt(subject);
  yield* inState(work)(domain);
  yield* operation(DomainWork.leave(domain, work));
});

/** What the registrar knows of a domain at this moment, which whoever has it may always know. */
export const information = (subject: Subject) =>
  consult(subject, "find", inState("sync"), (registrar, { name }) => registrar.find(name));

export interface Availability {
  readonly name: HostName;
  /** `unknown` if nobody could tell: staff find out when they register it. */
  readonly status: "available" | "premium" | "taken" | "unknown";
  /** Whether the registry wants more for it than for others, whoever has it. */
  readonly isPremium: boolean;
  /** What the registrar asks for a `premium` one, if it says so. */
  readonly costs: PremiumCosts | null;
}

const all = (status: Availability["status"], names: ReadonlyArray<HostName>) =>
  Array.map(names, (name): Availability => ({ name, status, isPremium: false, costs: null }));

/** Both prices, as nobody shall order a name without knowing what it will cost next year. */
const costsOf = (premium: Premium): PremiumCosts | null =>
  premium.register === null || premium.renew === null ? null : { register: premium.register, renew: premium.renew };

/** Asks a registrar about names, and answers all of them. If it does not tell, the others still do. */
const ask = (registrar: RegistrarName, names: ReadonlyArray<HostName>) =>
  Effect.flatMap(Modules.registrar(registrar), (opened) => opened.check(names)).pipe(
    Effect.map(
      Array.map(({ name, isAvailable, premium }): Availability => ({
        name,
        status: isAvailable ? (premium === null ? "available" : "premium") : "taken",
        isPremium: premium !== null,
        costs: isAvailable && premium !== null ? costsOf(premium) : null,
      })),
    ),
    Effect.map((told) => [...told, ...all("unknown", Array.difference(names, Array.map(told, Struct.get("name"))))]),
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("A registrar did not tell which names are free.", registrar, error),
        all("unknown", names),
      ),
    ),
  );

/** Those of some names that a customer has here, or is about to have. */
const oursAmong = Effect.fnUntraced(function* (names: ReadonlyArray<HostName>) {
  const { read } = yield* Database;
  const { domains } = tables;
  const found = yield* read
    .select({ name: domains.name })
    .from(domains)
    .where(
      and(
        inArray(domains.name, [...names]),
        inArray(domains.status, ["pending", ...ComingDomainStatus.literals, ...LiveDomainStatus.literals]),
      ),
    );
  return HashSet.fromIterable(Array.map(found, Struct.get("name")));
});

/** Those of some extensions that are on sale, in the order of the operator, and the registrar of each. */
export const soldAmong = Effect.fnUntraced(function* (extensions: ReadonlyArray<Extension>) {
  const { read } = yield* Database;
  const { tlds } = tables;
  return yield* read
    .select({ tld: tlds.tld, registrar: tlds.registrar })
    .from(tlds)
    .where(inArray(tlds.tld, [...extensions]))
    .orderBy(asc(tlds.position), asc(tlds.tld));
});

/** About how many names a registrar is asked at once, and how many such questions wait for it at the same time. */
const together = 50;
const patiently = { concurrency: 4, unordered: true };

/** What registrars say of the names that they would register, as soon as each does. Registries tell where none can. */
const answersOn = (names: ReadonlyArray<HostName>, sold: Effect.Success<ReturnType<typeof soldAmong>>) => {
  const soldBy = (registrar: RegistrarName | null) =>
    Array.filter(names, (name) =>
      Array.some(sold, (one) => one.registrar === registrar && Option.contains(extensionOf(name), one.tld)),
    );
  const registrars = Array.dedupe(Array.filter(Array.map(sold, Struct.get("registrar")), Predicate.isNotNull));
  return Stream.mergeAll(
    Array.map(registrars, (registrar) =>
      Stream.fromIterable(Array.chunksOf(soldBy(registrar), together)).pipe(
        Stream.mapEffect((some) => ask(registrar, some), patiently),
      ),
    ),
    { concurrency: "unbounded" },
  ).pipe(Stream.merge(Stream.map(Whois.availability(soldBy(null)), (answer) => [answer])));
};

/** What is known now of names, whether or not somebody has them here. */
export const stateOf = Effect.fn("Registration.stateOf")(function* (names: ReadonlyArray<HostName>) {
  const sold = yield* inquiry(soldAmong(Array.getSomes(Array.map(names, extensionOf))));
  return Array.flatten(yield* Stream.runCollect(answersOn(names, sold)));
});

/** Writes down what is asked for premium names, so that they can be ordered. */
const noted = Effect.fnUntraced(function* (found: ReadonlyArray<Availability>) {
  const answered = Array.filter(found, ({ status }) => status !== "unknown");
  const changed = answered.length === 0 ? [] : yield* Premiums.note(answered);
  return Array.map(found, (answer) => ({ ...answer, isNews: Array.contains(changed, answer.name) }));
});

/**
 * Asks whether names can still be registered, and tells it of some after the other, as somebody answers. Those whose
 * extension is not sold are left out, unless someone has such a domain here already.
 */
export const answers = (names: ReadonlyArray<HostName>) =>
  Effect.gen(function* () {
    const { sold, taken } = yield* inquiry(
      Effect.all({ taken: oursAmong(names), sold: soldAmong(Array.getSomes(Array.map(names, extensionOf))) }),
    );
    const [open, ours] = Array.partition(names, (name) =>
      HashSet.has(taken, name) ? Result.fail(name) : Result.succeed(name),
    );
    return Stream.concat(Stream.make(all("taken", ours)), answersOn(open, sold));
  }).pipe(
    Stream.unwrap,
    Stream.filter((told) => Array.isReadonlyArrayNonEmpty(told)),
    Stream.mapEffect(noted),
    Stream.withSpan("Registration.answers"),
  );

/** The same in the order of the names, once all have answered. */
export const check = (names: ReadonlyArray<HostName>) =>
  Effect.map(Stream.runCollect(answers(names)), (told) => {
    const found = Array.flatten(told);
    return Array.getSomes(Array.map(names, (name) => Array.findFirst(found, (answer) => answer.name === name)));
  });

interface Wish {
  readonly wanted: WantedDomain;
  /** What the names may end with. */
  readonly extensions: ReadonlyArray<Extension>;
  readonly ideas: Ideas;
  /** Whether a name would be of use. Nobody is asked about the others. */
  readonly suits: (name: HostName) => boolean;
}

/** How many extensions suggestions have if the operator does not choose them. */
const usualExtensions = 4;

const canSuggest = (registrar: RegistrarName) =>
  Effect.map(registrarOf(registrar), ({ nature }) => Array.contains(nature.abilities, "suggestions"));

/**
 * Names that are free and come near to what someone looks for. Registrars that
 * propose names are asked for them; wsctl has ideas of its own for the other
 * extensions. There are none where nobody can tell what is free.
 */
export const suggest = Effect.fn("Registration.suggest")(function* ({ extensions, ideas, suits, wanted }: Wish) {
  const { settings, sold } = yield* inquiry(
    Effect.all({ settings: Effect.map(Office, Struct.get("settings")), sold: soldAmong(extensions) }),
  );
  const { suggestedExtensions, suggestions: most } = settings;
  if (most === 0) return [];
  const chosen = Array.filter(sold, ({ tld }) => Array.contains(suggestedExtensions, tld));
  const [from, atMost] = chosen.length > 0 ? [chosen, chosen.length] : [sold, usualExtensions];
  const askable = yield* Stream.fromIterable(from, { chunkSize: 1 }).pipe(
    Stream.filterEffect(({ registrar, tld }) =>
      Predicate.isNull(registrar) ? Whois.isKnown(tld) : Effect.succeed(true),
    ),
    Stream.take(atMost),
    Stream.runCollect,
  );
  const extensionsAt = (isTheirs: (registrar: RegistrarName | null) => boolean) =>
    Array.flatMap(askable, ({ registrar, tld }) => (isTheirs(registrar) ? [tld] : []));

  const proposers = yield* Effect.filter(
    Array.dedupe(Array.filter(Array.map(askable, Struct.get("registrar")), Predicate.isNotNull)),
    canSuggest,
  );
  const proposed = yield* Effect.forEach(
    proposers,
    (name) =>
      Modules.registrar(name).pipe(
        Effect.flatMap((registrar) => offered(registrar.suggestions)),
        Effect.flatMap((propose) =>
          propose(
            Array.join(wanted.words, " "),
            extensionsAt((registrar) => registrar === name),
            most,
          ),
        ),
        Effect.catch((error) =>
          Effect.as(Effect.logWarning("A registrar did not propose names.", name, error), Array.empty<HostName>()),
        ),
      ),
    { concurrency: "unbounded" },
  );
  const byHand = extensionsAt(Predicate.isNull);
  const near = namesNear(
    wanted,
    extensionsAt((registrar) => registrar === null || !Array.contains(proposers, registrar)),
    ideas,
  );
  const names = Array.dedupe(Array.filter(inTurns([...proposed, near]), suits));
  const [atRegistrars, atRegistries] = Array.partition(names, (name) =>
    Array.some(byHand, (tld) => Option.contains(extensionOf(name), tld)) ? Result.fail(name) : Result.succeed(name),
  );
  const taken = yield* inquiry(oursAmong(atRegistries));
  const [asked, told] = yield* Effect.all(
    [
      // Many of the names that come to mind are taken.
      check(Array.take(atRegistrars, most * 3)),
      Whois.firstFree(
        Array.filter(atRegistries, (name) => !HashSet.has(taken, name)),
        most,
      ),
    ],
    { concurrency: "unbounded" },
  );
  const free = pipe(
    [...asked, ...told],
    Array.filter(({ costs, status }) => status === "available" || costs !== null),
    Array.map((answer) => [answer.name, answer] as const),
    HashMap.fromIterable,
  );
  return pipe(
    names,
    Array.map((name) => HashMap.get(free, name)),
    Array.getSomes,
    Array.take(most),
  );
});
