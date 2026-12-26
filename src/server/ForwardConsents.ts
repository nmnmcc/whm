/**
 * Asks whoever reads at an address outside an account whether mail of its customer may go there. Until they agree, such a
 * forward waits, at a domain as at a website.
 */
import { eq, inArray } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Order, Predicate, Redacted, Struct } from "effect";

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
 * To whom mail of the account goes without a question. Anybody can order a website under a name that is not theirs, so the
 * domain of one only counts once it leads here.
 */
export const familiar = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const domainsReached = yield* Reach.ofDomains;
  const servicesReached = yield* Reach.ofServices;
  const domains = yield* read.query.domains.findMany({
    columns: { name: true },
    where: {
      customerId: customer.id,
      status: { in: [...LiveDomainStatus.literals] },
      RAW: (one) => given(domainsReached(one)),
    },
  });
  const websites = yield* read.query.services.findMany({
    columns: { domain: true },
    where: {
      customerId: customer.id,
      status: { in: [...RunningServiceStatus.literals] },
      domain: { isNotNull: true },
      RAW: (one) => given(servicesReached(one)),
    },
    with: { look: { columns: { domain: true, leading: true } } },
  });
  // Whoever gets to one website is not told who else reads mail of the account.
  const isLimited = Predicate.isNotNull(yield* Reach.OnlyWebsite);
  const agreed = isLimited
    ? []
    : yield* read.query.forwardConsents.findMany({
        columns: { email: true },
        where: { customerId: customer.id, agreedAt: { isNotNull: true } },
      });
  const own = yield* whoeverActs;
  return {
    domains: Array.dedupe([
      ...Array.map(domains, Struct.get("name")),
      ...Array.flatMap(websites, ({ domain, look }) =>
        domain !== null && look?.domain === domain && look.leading === "here" ? [domain] : [],
      ),
    ]),
    addresses: Array.dedupe([
      ...Array.map(agreed, Struct.get("email")),
      ...(own?.isProven === true ? [own.email] : []),
    ]),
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
    familiar: (yield* isAsking) ? yield* familiar : null,
  };
});

/** Why nobody can be asked now, if that is so. */
const hindrance = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  if ((yield* whoeverActs)?.isProven === false) return "email_not_verified" as const;
  const asked = yield* read.query.forwardConsents.findMany({
    columns: { id: true },
    where: { customerId: customer.id, agreedAt: { isNull: true }, until: { gt: now } },
  });
  return asked.length >= mostAsked ? ("too_many_asked" as const) : null;
});

/** What a change of forwards is told of them before it is made. */
export const prepare = Effect.fn("ForwardConsents.prepare")(function* (place: Place, asks: boolean) {
  const { awaited, familiar: own } = yield* beside(place);
  return {
    awaited,
    familiar: asks ? (own ?? (yield* familiar)) : null,
    hindrance: asks ? yield* hindrance : null,
  };
});
export type Prepared = Effect.Success<ReturnType<typeof prepare>>;

/** Refuses a change for which somebody would have to be asked, if that cannot be now. */
export const requireAsked = ({ hindrance: why }: Prepared, { asked }: Pick<Parted<Passage>, "asked">) =>
  Predicate.isNotNull(why) && Array.isReadonlyArrayNonEmpty(asked) ? refuse(why) : Effect.void;

/** Asks whoever reads at an address, unless they were asked within a day. The page of the link has all that waits for them. */
const ask = Effect.fnUntraced(function* (email: Email) {
  yield* Logins.requireProvenActor;
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  const before = yield* read.query.forwardConsents.findFirst({ where: { customerId: customer.id, email } });
  const isFresh =
    before !== undefined &&
    DateTime.isGreaterThan(before.until, now) &&
    DateTime.isGreaterThan(DateTime.addDuration(before.askedAt, Duration.days(1)), now);
  if (before !== undefined && (Predicate.isNotNull(before.agreedAt) || isFresh)) return before.id;
  const { digest, token } = yield* Tokens.make;
  const values = { digest, askedAt: now, until: DateTime.addDuration(now, Duration.days(askedFor)) };
  const { id } = yield* known(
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
    { _tag: "ForwardRequested", consentId: id, link: Redacted.make(href) },
  );
  yield* auditAccount({ _tag: "ForwardConsentAsked", to: email });
  return id;
});

const letGo = Effect.fnUntraced(function* (ids: ReadonlyArray<AwaitedForwardId>) {
  const writer = yield* Writer;
  if (Array.isReadonlyArrayNonEmpty(ids)) {
    yield* writer.delete(awaitedForwards).where(inArray(awaitedForwards.id, [...ids]));
  }
});

/** Writes down what waits from now on and what does not any more, once the change is made. */
export const record = Effect.fn("ForwardConsents.record")(function* (
  place: Place,
  { asked, dropped }: Pick<Parted<Passage>, "asked" | "dropped">,
) {
  const writer = yield* Writer;
  const gone = Array.filter(yield* waitingAt(place), ({ consent, mailbox }) =>
    isAmong(dropped, { mailbox, target: consent.email }),
  );
  yield* letGo(Array.map(gone, Struct.get("id")));
  yield* Effect.forEach(
    asked,
    Effect.fnUntraced(function* ({ mailbox, target }) {
      const consentId = yield* ask(target);
      yield* writer
        .insert(awaitedForwards)
        .values({ consentId, ...place, mailbox })
        .onConflictDoNothing();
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
        yield* writer.delete(forwardConsents).where(eq(forwardConsents.id, found.id));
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
