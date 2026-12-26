/**
 * Asks whoever reads at an address outside an account whether mail of its customer may go there. Until they agree, such a
 * forward waits, at a domain as at a website.
 */
import { eq, inArray } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Order, Predicate, Redacted, Result, Struct } from "effect";

import {
  askedFor,
  type AwaitedForward,
  type Familiar,
  type ForwardAnswer,
  type ForwardRequest,
  isAmong,
  mostAsked,
  type Parted,
  type Passage,
} from "#domain/ForwardConsents";
import type { AwaitedForwardId, DomainId, ServiceId } from "#domain/Ids";
import type { Email, HostName } from "#domain/Text";
import { LiveDomainStatus, RunningServiceStatus } from "#domain/Vocabulary";

import { Actor, asCustomer } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import { mail, provision, registrar } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import { Account, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Reach from "./Reach.ts";
import * as Tokens from "./security/Tokens.ts";
import { forwardConsentPage } from "./Site.ts";

const { awaitedForwards, forwardConsents } = tables;

interface Waiting {
  readonly mailbox: string;
  readonly domain: { readonly name: HostName } | null;
  readonly service: { readonly domain: HostName | null } | null;
}

/** The addresses in full whose mail waits. */
export const addressesOf = (forwards: ReadonlyArray<Waiting>): ReadonlyArray<string> => {
  const all = Array.map(
    forwards,
    ({ domain, mailbox, service }) => `${mailbox}@${domain?.name ?? service?.domain ?? ""}`,
  );
  return Array.sort(Array.dedupe(all), Order.String);
};

/** Where the forwards are. */
export type Place =
  | { readonly domainId: DomainId; readonly serviceId: null }
  | { readonly domainId: null; readonly serviceId: ServiceId };

export const atDomain = (domainId: DomainId): Place => ({ domainId, serviceId: null });
export const atService = (serviceId: ServiceId): Place => ({ domainId: null, serviceId });

/** Whether somebody has to agree to what whoever acts has forwarded. Staff know what they do. */
export const isAsking = Effect.map(Actor, asCustomer);

/** The address of whoever acts, and whether they have shown that it is theirs. Nothing if that is nobody of an account. */
const whoeverActs = Effect.gen(function* () {
  const { read } = yield* Database;
  const actor = yield* Actor;
  if (actor._tag !== "User") return null;
  const { email, verifiedAt } = yield* known(
    read.query.users.findFirst({ where: { id: actor.id }, columns: { email: true, verifiedAt: true } }),
  );
  return { email, isProven: Predicate.isNotNull(verifiedAt) };
});

/**
 * The domains whose mail is the customer's for certain, as far as whoever acts gets to them. Anybody can order a website
 * under a name that is not theirs, so the domain of one only counts once it leads here.
 */
const domainsReached = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const reachesDomain = yield* Reach.ofDomains;
  const reachesService = yield* Reach.ofServices;
  const domains = yield* read.query.domains.findMany({
    columns: { name: true },
    where: {
      customerId: customer.id,
      status: { in: [...LiveDomainStatus.literals] },
      RAW: (one) => given(reachesDomain(one)),
    },
  });
  const websites = yield* read.query.services.findMany({
    columns: { domain: true },
    where: {
      customerId: customer.id,
      status: { in: [...RunningServiceStatus.literals] },
      domain: { isNotNull: true },
      RAW: (one) => given(reachesService(one)),
    },
    with: { look: { columns: { domain: true, leading: true } } },
  });
  return Array.dedupe([
    ...Array.map(domains, Struct.get("name")),
    ...Array.flatMap(websites, ({ domain, look }) =>
      domain !== null && look?.domain === domain && look.leading === "here" ? [domain] : [],
    ),
  ]);
});

/** Everybody whom the account has asked, with what came of it. */
const consentsOf = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.forwardConsents.findMany({
    columns: { email: true, askedAt: true, until: true, agreedAt: true },
    where: { customerId: customer.id },
  });
});

const agreedIn = (consents: Effect.Success<typeof consentsOf>): ReadonlyArray<Email> =>
  Array.flatMap(consents, ({ agreedAt, email }) => (agreedAt === null ? [] : [email]));

/** To whom mail of the account goes without a question, whoever acts and whatever they get to see of it. */
const trusted = Effect.gen(function* () {
  const own = yield* whoeverActs;
  return {
    domains: yield* Effect.provideService(domainsReached, Reach.OnlyWebsite, null),
    addresses: [...agreedIn(yield* consentsOf), ...(own?.isProven === true ? [own.email] : [])],
  } satisfies Familiar;
});

/** What of that whoever looks may see. Who gets to one website is not told who else reads mail of the account. */
const shown = Effect.gen(function* () {
  const own = yield* whoeverActs;
  const isLimited = Predicate.isNotNull(yield* Reach.OnlyWebsite);
  return {
    domains: yield* domainsReached,
    addresses: [...(isLimited ? [] : agreedIn(yield* consentsOf)), ...(own?.isProven === true ? [own.email] : [])],
  } satisfies Familiar;
});

/** What waits at a domain or a website, whose readers can still agree or have just done so. */
const waitingAt = Effect.fnUntraced(function* ({ domainId, serviceId }: Place) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  return yield* read.query.awaitedForwards.findMany({
    where: {
      ...(domainId === null ? { serviceId } : { domainId }),
      consent: { OR: [{ until: { gt: now } }, { agreedAt: { isNotNull: true } }] },
    },
    with: { consent: true },
    orderBy: { mailbox: "asc", id: "asc" },
  });
});

/** What stands beside the forwards of a domain or a website of the account. */
export const beside = Effect.fn("ForwardConsents.beside")(function* (place: Place) {
  const waiting = yield* waitingAt(place);
  return {
    awaited: Array.map(waiting, ({ consent, mailbox }): AwaitedForward => ({
      mailbox,
      target: consent.email,
      until: consent.until,
    })),
    familiar: (yield* isAsking) ? yield* shown : null,
  };
});

/** Since the same account has asked the same address, so much time has to pass before there is another mail. */
const pause = Duration.days(1);

/** What a change of forwards is told of them before it is made. */
export const prepare = Effect.fn("ForwardConsents.prepare")(function* (place: Place, asks: boolean) {
  const { now } = yield* Office;
  const { awaited } = yield* beside(place);
  if (!asks) return { awaited, familiar: null, isProven: true, open: [], recent: [] };
  const consents = Array.filter(yield* consentsOf, ({ agreedAt }) => agreedAt === null);
  const emails = (some: typeof consents) => Array.map(some, Struct.get("email"));
  return {
    awaited,
    familiar: yield* trusted,
    isProven: (yield* whoeverActs)?.isProven !== false,
    /** Those who can still answer. */
    open: emails(Array.filter(consents, ({ until }) => DateTime.isGreaterThan(until, now))),
    /** Those who have got a mail within a day, whatever they said to it. */
    recent: emails(
      Array.filter(consents, ({ askedAt }) => DateTime.isGreaterThan(DateTime.addDuration(askedAt, pause), now)),
    ),
  };
});
export type Prepared = Effect.Success<ReturnType<typeof prepare>>;

/** Mails to one address, whichever accounts want to forward to it. */
const toAddress: Limits.Limit = { limit: 10, window: "1 day" };

/** Refuses a change for which somebody would have to be asked, if that cannot be now. Nothing has been changed by then. */
export const requireAsked = Effect.fn("ForwardConsents.requireAsked")(function* (
  { isProven, open, recent }: Prepared,
  { asked }: Pick<Parted<Passage>, "asked">,
) {
  const targets = Array.dedupe(Array.map(asked, Struct.get("target")));
  if (!isProven && Array.isReadonlyArrayNonEmpty(targets)) return yield* refuse("email_not_verified");
  const [others, waiting] = Array.partition(targets, (one) =>
    Array.contains(open, one) ? Result.fail(one) : Result.succeed(one),
  );
  // Whoever has declined is left alone for a while.
  if (Array.isReadonlyArrayNonEmpty(Array.intersection(others, recent))) return yield* refuse("asked_lately");
  if (open.length + others.length > mostAsked) return yield* refuse("too_many_asked");
  const mailed = [...others, ...Array.difference(waiting, recent)];
  return yield* Effect.forEach(mailed, (one) => Limits.allow(["forward consents", one], toAddress), { discard: true });
});

/** Asks whoever reads at an address, unless they were asked within a day. The page of the link has all that waits for them. */
const ask = Effect.fnUntraced(function* (email: Email) {
  yield* Logins.requireProvenActor;
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  const before = yield* read.query.forwardConsents.findFirst({ where: { customerId: customer.id, email } });
  const isAsked = before !== undefined && DateTime.isGreaterThan(DateTime.addDuration(before.askedAt, pause), now);
  if (before !== undefined && (Predicate.isNotNull(before.agreedAt) || isAsked)) return before;
  const { digest, token } = yield* Tokens.make;
  const values = { digest, askedAt: now, until: DateTime.addDuration(now, Duration.days(askedFor)) };
  const made = yield* known(
    first(
      writer
        .insert(forwardConsents)
        .values({ customerId: customer.id, email, ...values })
        .onConflictDoUpdate({ target: [forwardConsents.customerId, forwardConsents.email], set: values })
        .returning(),
    ),
  );
  const reader = yield* read.query.users.findFirst({ where: { email }, columns: { language: true } });
  const { language } = reader ?? customer;
  const { href } = yield* forwardConsentPage(token);
  yield* mail(
    { _tag: "Newcomer", email, language },
    { _tag: "ForwardRequested", consentId: made.id, link: Redacted.make(href) },
  );
  yield* auditAccount({ _tag: "ForwardConsentAsked", to: email });
  return made;
});

const letGo = Effect.fnUntraced(function* (ids: ReadonlyArray<AwaitedForwardId>) {
  const writer = yield* Writer;
  if (Array.isReadonlyArrayNonEmpty(ids)) {
    yield* writer.delete(awaitedForwards).where(inArray(awaitedForwards.id, [...ids]));
  }
});

/** Has the forwards of a place go on whose readers have agreed. */
const goOn = ({ domainId, serviceId }: Place) =>
  domainId === null ? provision(serviceId, "agreedMail") : registrar(domainId, "agreedForwards");

/** Writes down what waits from now on and what does not any more, once the change is made. */
export const record = Effect.fn("ForwardConsents.record")(function* (
  place: Place,
  { asked, dropped }: Pick<Parted<Passage>, "asked" | "dropped">,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const gone = Array.filter(yield* waitingAt(place), ({ consent, mailbox }) =>
    isAmong(dropped, { mailbox, target: consent.email }),
  );
  yield* letGo(Array.map(gone, Struct.get("id")));
  yield* Effect.forEach(
    asked,
    Effect.fnUntraced(function* ({ mailbox, target }) {
      const { agreedAt: agreed, id: consentId, until } = yield* ask(target);
      // They may have answered while the registrar or the panel was at work.
      const isDeclined = Predicate.isNull(agreed) && DateTime.isLessThanOrEqualTo(until, now);
      if (isDeclined) return;
      yield* writer
        .insert(awaitedForwards)
        .values({ consentId, ...place, mailbox })
        .onConflictDoNothing();
      if (Predicate.isNotNull(agreed)) yield* goOn(place);
    }),
    { discard: true },
  );
});

/** What waits at a place whose readers have agreed by now. */
export const agreedAt = Effect.fn("ForwardConsents.agreedAt")(function* (place: Place) {
  const waiting = yield* waitingAt(place);
  return Array.flatMap(waiting, ({ consent, mailbox }) =>
    Predicate.isNull(consent.agreedAt) ? [] : [{ mailbox, target: consent.email }],
  );
});

/** The question that a link is of, as long as nobody has answered it and there is something to agree to. */
const find = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.forwardConsents.findFirst({
    where: { digest: { eq: yield* Tokens.digestOf(token) }, until: { gt: now }, agreedAt: { isNull: true } },
    with: {
      customer: { columns: { id: true, name: true } },
      forwards: { with: { domain: { columns: { name: true } }, service: { columns: { domain: true } } } },
    },
  });
  return found === undefined || Array.isReadonlyArrayEmpty(found.forwards) ? null : found;
});

/** What somebody is asked. Nothing if the link does not work any more. */
export const view = Effect.fn("ForwardConsents.view")(function* (token: Redacted.Redacted) {
  const found = yield* find(token);
  if (Predicate.isNull(found)) return null;
  return {
    customer: found.customer.name,
    reader: found.email,
    addresses: addressesOf(found.forwards),
    until: found.until,
  } satisfies ForwardRequest;
});

/** Has the mail go there from now on, or forgets that it was wanted. */
export const answer = Effect.fn("ForwardConsents.answer")(function* (
  token: Redacted.Redacted,
  { agrees }: ForwardAnswer,
) {
  const found = yield* find(token);
  if (Predicate.isNull(found)) return yield* refuse("link_expired");
  return yield* withAccount(found.customer.id)(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      if (!agrees) {
        // That they were asked is kept, or they could be asked again at once.
        yield* writer
          .update(forwardConsents)
          .set({ until: now, agreedAt: null })
          .where(eq(forwardConsents.id, found.id));
        yield* letGo(Array.map(found.forwards, Struct.get("id")));
        return yield* auditAccount({ _tag: "ForwardConsentDeclined", by: found.email });
      }
      yield* writer.update(forwardConsents).set({ agreedAt: now }).where(eq(forwardConsents.id, found.id));
      const { forwards } = found;
      yield* Effect.forEach(
        Array.dedupe(Array.flatMap(forwards, ({ domainId }) => (domainId === null ? [] : [domainId]))),
        (id) => registrar(id, "agreedForwards"),
        { discard: true },
      );
      yield* Effect.forEach(
        Array.dedupe(Array.flatMap(forwards, ({ serviceId }) => (serviceId === null ? [] : [serviceId]))),
        (id) => provision(id, "agreedMail"),
        { discard: true },
      );
      return yield* auditAccount({ _tag: "ForwardConsentGiven", by: found.email });
    }),
  );
});
