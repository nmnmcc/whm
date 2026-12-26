/**
 * Who gets mails about the network. An account gets those about the servers of
 * its services until it chooses otherwise, and they go to its people like all
 * others. Whoever has no account leaves an address, and shows that it is theirs.
 */
import { and, asc, eq, inArray, ne, notInArray, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Order, Redacted, Result, Schema, Struct } from "effect";
import { Base64Url } from "effect/encoding";

import { isCopied, isOver } from "#domain/ContactRights";
import { NotFound } from "#domain/Errors";
import { FollowerInput, type FollowingInput, type NetworkNews, usualNews } from "#domain/Following";
import type { ContactId, NetworkIssueId, ServerId } from "#domain/Ids";
import type { AudienceQuery } from "#domain/IssueRecords";
import type { NetworkMessage } from "#domain/Message";
import type { Email } from "#domain/Text";
import { type IssueKind, LiveServiceStatus, mayRead, OpenCustomerStatus } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail, mailCustomer } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, asked, audit, auditAccount, Office, officeWording, operation } from "./Operation.ts";
import { admission, type Reader } from "./Readers.ts";
import { Vault } from "./security/Vault.ts";
import { confirmFollowingPage } from "./Site.ts";

const { contacts, customers, followers, issueFollowings, networkIssues, serverFollowings, servers, services } = tables;

type Issue = Pick<typeof networkIssues.$inferSelect, "id" | "kind" | "serverId">;
/** One that is there, or one that somebody is still writing. */
type AnyIssue = Pick<Issue, "kind" | "serverId"> & { readonly id: NetworkIssueId | null };

/** As what customers hear of an issue while it goes on. */
const newsOf = (kind: IssueKind): NetworkNews => (kind === "maintenance" ? "maintenance" : "outage");

/** Whether a customer has a live service, on one server or on any. */
const hasService = (customerId: SQLWrapper, on?: SQL) =>
  sql<boolean>`exists (select from ${services}
    where ${and(eq(services.customerId, customerId), inArray(services.status, LiveServiceStatus.literals), on)})`;

/** Whether a customer follows a server: as they have chosen, or because of a service on it. */
const followsServer = (customerId: SQLWrapper, serverId: SQLWrapper) =>
  sql<boolean>`coalesce(
    (select ${serverFollowings.isFollowed} from ${serverFollowings}
      where ${and(eq(serverFollowings.customerId, customerId), eq(serverFollowings.serverId, serverId))}),
    ${hasService(customerId, eq(services.serverId, serverId))})`;

/** Whether a customer wants to hear of an issue: as they have said of it, or else by its server and what there is to tell. */
const wants = ({ id, serverId }: AnyIssue, news: NetworkNews) =>
  sql<boolean>`coalesce(
    (select ${issueFollowings.isFollowed} from ${issueFollowings}
      where ${and(eq(issueFollowings.customerId, customers.id), id === null ? sql`false` : eq(issueFollowings.issueId, id))}),
    ${customers.networkNews} @> jsonb_build_array(${news}::text)
      and ${serverId === null ? hasService(customers.id) : followsServer(customers.id, sql`${serverId}::uuid`)})`;

/** The accounts that get mails about an issue. If the state of the network is for nobody, it is for those who have a service there. */
const accountsFor = Effect.fnUntraced(function* (issue: AnyIssue, news: NetworkNews) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const isAdmitted = mayRead(settings.networkReaders, true)
    ? undefined
    : issue.serverId === null
      ? sql`false`
      : hasService(customers.id, eq(services.serverId, issue.serverId));
  return yield* read
    .select({ id: customers.id, email: customers.email, language: customers.language })
    .from(customers)
    .where(and(inArray(customers.status, OpenCustomerStatus.literals), isAdmitted, wants(issue, news)))
    .orderBy(asc(customers.id));
});

/** Those without an account who get mails about the network, but for the addresses that get them anyway. */
const strangersFor = Effect.fnUntraced(function* (news: NetworkNews, reached: ReadonlyArray<Email>) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  if (!mayRead(settings.networkReaders, false) || !Array.contains(usualNews, news)) return [];
  return yield* read
    .select({ email: followers.email, language: followers.language })
    .from(followers)
    .where(notInArray(followers.email, [...reached]))
    .orderBy(asc(followers.email));
});

/** Everybody who gets a mail about an issue, each of them once. */
const recipientsOf = Effect.fnUntraced(function* (issue: AnyIssue, news: NetworkNews) {
  const accounts = yield* accountsFor(issue, news);
  const strangers = yield* strangersFor(
    news,
    Array.flatMap(accounts, ({ email }) => Array.fromNullishOr(email)),
  );
  return { accounts, strangers };
});

/** How many would get a mail about an issue now, and in which languages. */
export const audience = Effect.fn("Following.audience")(function* ({ issueId, kind, serverId }: AudienceQuery) {
  const issue = { id: issueId ?? null, kind, serverId: serverId ?? null };
  const { accounts, strangers } = yield* recipientsOf(issue, newsOf(kind));
  const all = Array.map([...accounts, ...strangers], Struct.get("language"));
  const languages = Array.map(Array.dedupe(all), (language) => ({
    language,
    recipients: Array.countBy(all, (one) => one === language),
  }));
  return {
    recipients: all.length,
    languages: Array.sortWith(languages, ({ recipients }) => -recipients, Order.Number),
  };
});

/** Sends a message about an issue to everybody who follows it, and answers how many they are. */
const spread = Effect.fnUntraced(function* (issue: Issue, news: NetworkNews, message: NetworkMessage) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { accounts, strangers } = yield* recipientsOf(issue, news);
  yield* Effect.forEach(accounts, ({ id }) => mailCustomer(id, message), { discard: true });
  yield* Effect.forEach(strangers, ({ email }) => mail({ _tag: "Follower", email }, message), { discard: true });
  yield* writer.update(networkIssues).set({ mailedAt: now }).where(eq(networkIssues.id, issue.id));
  return accounts.length + strangers.length;
});

/** Tells everybody who follows an issue what is new about it, and answers how many they are. */
export const tellOf = (issue: Issue, message: NetworkMessage) => spread(issue, newsOf(issue.kind), message);

/** Tells those who want to know what was learned from an issue. */
export const tellSummary = (issue: Issue) => spread(issue, "summary", { _tag: "IssueSummary", issueId: issue.id });

/** Lets somebody who may know the state of the network choose what they hear of it. */
const admit = Effect.gen(function* () {
  const { settings } = yield* Office;
  if (!mayRead(settings.networkReaders, true)) return yield* new NotFound();
  return undefined;
});

/** The servers that customers know, and which of them the account follows and has services on. */
const serversOf = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const customerId = sql`${customer.id}::uuid`;
  return yield* read
    .select({
      id: servers.id,
      name: servers.publicName,
      isUsed: hasService(customerId, eq(services.serverId, servers.id)),
      isFollowed: followsServer(customerId, servers.id),
    })
    .from(servers)
    .where(ne(servers.publicName, ""))
    .orderBy(asc(servers.publicName), asc(servers.id));
});

/** The contacts who can get mails about the network: those who get to all of the account, and whose time is not over. */
const contactsOf = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const all = yield* read.query.contacts.findMany({
    where: { customerId: customer.id },
    columns: { id: true, name: true, email: true, copies: true, rights: true },
    orderBy: { id: "asc" },
  });
  return Array.filter(all, ({ rights }) => isCopied(rights)("network") && !isOver(rights, today));
});

/** What the account follows, and what there is to choose from. */
export const view = Effect.gen(function* () {
  yield* admit;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return {
    servers: Array.map(yield* serversOf, Struct.omit(["isUsed"])),
    news: customer.networkNews,
    people: [
      {
        id: "owner" as const,
        name: customer.name,
        email: customer.email,
        isReader: !settings.chooseMails || Array.contains(customer.mailKinds, "network"),
        isFixed: !settings.chooseMails,
      },
      ...Array.map(yield* contactsOf, ({ copies, email, id, name }) => ({
        id,
        name,
        email,
        isReader: Array.contains(copies, "network"),
        isFixed: false,
      })),
    ],
  };
}).pipe(Effect.withSpan("Following.view"));

const contained = <A>(all: ReadonlyArray<A>, some: ReadonlyArray<A>) =>
  Array.isReadonlyArrayEmpty(Array.difference(some, all)) ? Effect.void : Effect.fail(new NotFound());

/** Chooses what the account hears of, and who of it. */
export const choose = Effect.fn("Following.choose")(function* (input: FollowingInput) {
  yield* admit;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const known = yield* serversOf;
  yield* contained<ServerId>(Array.map(known, Struct.get("id")), input.servers);
  const isOwner = Array.contains(input.readers, "owner");
  const readers = Array.flatMap(input.readers, (reader) => (reader === "owner" ? [] : [reader]));
  const offered = Array.map(yield* contactsOf, Struct.get("id"));
  yield* contained<ContactId>(offered, readers);
  yield* writer.delete(serverFollowings).where(eq(serverFollowings.customerId, customerId));
  const chosen = Array.filter(known, ({ id, isUsed }) => Array.contains(input.servers, id) !== isUsed);
  if (Array.isReadonlyArrayNonEmpty(chosen)) {
    yield* writer
      .insert(serverFollowings)
      .values(Array.map(chosen, ({ id, isUsed }) => ({ customerId, serverId: id, isFollowed: !isUsed })));
  }
  const { settings } = yield* Office;
  const others = Array.filter(customer.mailKinds, (kind) => kind !== "network");
  const mailKinds = !settings.chooseMails
    ? customer.mailKinds
    : isOwner
      ? Array.append(others, "network" as const)
      : others;
  yield* writer.update(customers).set({ networkNews: input.news, mailKinds }).where(eq(customers.id, customerId));
  yield* writer
    .update(contacts)
    .set({
      copies: sql`(${contacts.copies} - 'network')
        || case when ${inArray(contacts.id, readers)} then '["network"]'::jsonb else '[]'::jsonb end`,
    })
    .where(inArray(contacts.id, offered));
  yield* auditAccount({ _tag: "FollowingChanged" });
});

/** An issue that customers see. */
const told = Effect.fnUntraced(function* (id: NetworkIssueId) {
  const { read } = yield* Database;
  return yield* asked(read.query.networkIssues.findFirst({ where: { id, status: { isNotNull: true } } }));
});

/** Whether somebody of the account gets the mails about the network at all. */
const isReached = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return (
    !settings.chooseMails ||
    Array.contains(customer.mailKinds, "network") ||
    Array.some(yield* contactsOf, ({ copies }) => Array.contains(copies, "network"))
  );
});

/** Whether the account gets mails about an issue. */
export const ofIssue = Effect.fn("Following.ofIssue")(function* (id: NetworkIssueId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const issue = yield* told(id);
  const [found] = yield* read
    .select({ isWanted: wants(issue, newsOf(issue.kind)) })
    .from(customers)
    .where(eq(customers.id, customer.id));
  return { isFollowed: found?.isWanted === true && (yield* isReached) };
});

/** Has the account get mails about an issue, or no more of them. If nobody would get them, the owner does. */
export const follow = Effect.fn("Following.follow")(function* (id: NetworkIssueId, isFollowed: boolean) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { title } = yield* told(id);
  yield* writer
    .insert(issueFollowings)
    .values({ customerId: customer.id, issueId: id, isFollowed })
    .onConflictDoUpdate({ target: [issueFollowings.customerId, issueFollowings.issueId], set: { isFollowed } });
  if (isFollowed && !(yield* isReached)) {
    yield* writer
      .update(customers)
      .set({ mailKinds: Array.append(customer.mailKinds, "network") })
      .where(eq(customers.id, customer.id));
  }
  const { translate } = yield* officeWording;
  yield* auditAccount({ _tag: isFollowed ? "IssueFollowed" : "IssueUnfollowed", issueId: id, name: translate(title) });
});

const requests: Limits.Limit = { limit: 3, window: "1 day" };
const visits: Limits.Limit = { limit: 20, window: "1 hour" };

/** What the link in the mail to a new address says. */
const Invitation = Schema.fromJsonString(
  Schema.Struct({ ...FollowerInput.fields, validUntil: Schema.DateTimeUtcFromString }),
);

/**
 * Asks an address whether it is that of somebody who wants mails about the network. It gets the same mail if it follows
 * the network already, so nobody learns from this who does.
 */
export const invite = Effect.fn("Following.invite")(function* ({ email, language }: FollowerInput, reader: Reader) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["followers", Limits.visitorOf(ip)], visits);
  yield* Limits.allow(["followers", email], requests);
  return yield* operation(
    Effect.gen(function* () {
      const { now, settings } = yield* Office;
      yield* Effect.fromResult(admission(settings.networkReaders, reader));
      const validUntil = DateTime.add(now, { days: 1 });
      const text = yield* Effect.orDie(Schema.encodeEffect(Invitation)({ email, language, validUntil }));
      const sealed = yield* Vault.use((vault) => vault.seal("follower", Redacted.make(text)));
      const { href } = yield* confirmFollowingPage(Base64Url.encode(sealed));
      yield* mail(
        { _tag: "Follower", email },
        { _tag: "FollowerInvited", language, validUntil, link: Redacted.make(href) },
      );
    }),
  );
});

/** Has the address follow the network to which the link was sent. */
export const confirm = Effect.fn("Following.confirm")(function* (token: Redacted.Redacted) {
  const sealed = Result.getSuccess(Base64Url.decode(Redacted.value(token)));
  const opened = Option.isNone(sealed)
    ? Option.none()
    : yield* Vault.use((vault) => vault.tryOpen("follower", sealed.value));
  const invitation = Option.flatMap(opened, (text) => Schema.decodeOption(Invitation)(Redacted.value(text)));
  return yield* operation(
    Effect.gen(function* () {
      const { now } = yield* Office;
      const writer = yield* Writer;
      if (Option.isNone(invitation) || DateTime.isLessThan(invitation.value.validUntil, now)) {
        return yield* refuse("link_expired");
      }
      const { email, language } = invitation.value;
      // The log says what has changed. The same link posted again changes nothing.
      const changed = yield* writer
        .insert(followers)
        .values({ email, language, since: now })
        .onConflictDoUpdate({ target: followers.email, set: { language }, setWhere: ne(followers.language, language) })
        .returning({ email: followers.email });
      return yield* Array.isReadonlyArrayNonEmpty(changed) ? audit({ _tag: "FollowerAdded" }) : Effect.void;
    }),
  );
});

/** Sends an address no more mails about the network. */
export const isFollower = Effect.fn("Following.isFollower")(function* (email: Email) {
  const { read } = yield* Database;
  return (yield* read.$count(followers, eq(followers.email, email))) > 0;
});

export const leave = Effect.fn("Following.leave")(function* (email: Email) {
  const writer = yield* Writer;
  const gone = yield* writer.delete(followers).where(eq(followers.email, email)).returning({ email: followers.email });
  if (Array.isReadonlyArrayNonEmpty(gone)) yield* audit({ _tag: "FollowerRemoved" });
});
