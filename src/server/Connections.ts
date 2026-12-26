/** All connections as one list, and the tests of them. */
import { and, avg, count as counting, desc, eq, gte, inArray, isNotNull, max, ne, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, Option, Order, pipe, Result, Schema, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import {
  type AccountConnection,
  type AccountSecret,
  type ApplicationConnection,
  Connection,
  type ConnectionDay,
  type ConnectionState,
  type ConnectionTrial,
  ConnectionView,
  daysShown,
  type HookConnection,
  isEnding,
  type MailConnection,
  type SignInConnection,
  keyOf,
  needsSomebody,
} from "#domain/Connections";
import type { ApplicationId, HookId, IdentityProviderId, MailAccountId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { isByConsent } from "#domain/MailAccounts";
import type { AccountKind, ModuleInput, ModuleName, ModuleView } from "#domain/Modules";
import { mailDomainOf } from "#domain/Text";

import * as Applications from "./Applications.ts";
import { dayIn } from "./Books.ts";
import * as ConnectionSecrets from "./ConnectionSecrets.ts";
import * as ConnectionTests from "./ConnectionTests.ts";
import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Footing } from "./Footing.ts";
import * as Hooks from "./hooks/Hooks.ts";
import * as Identities from "./Identities.ts";
import { unread } from "./Incoming.ts";
import * as MailAccounts from "./MailAccounts.ts";
import * as Modules from "./Modules.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import { asked, inquiry, Office, officeWording, operation } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as SignInServices from "./SignInServices.ts";

const {
  applicationDays,
  connectionTests,
  emailLogs,
  hookDeliveries,
  identities,
  identityProviderDays,
  incomingMails,
  mailAccountDays,
  moduleLogs,
} = tables;

/** A connection as it is now. What its days were like is counted only for the list, and until when its secret is good is known of all alike. */
type Standing = Omit<ConnectionView, "days" | "secretEndsOn">;

/** Adds until when the secrets are good. Something that works needs somebody all the same before one of them is over. */
const withEnds = <E, R>(all: Effect.Effect<ReadonlyArray<Standing>, E, R>) =>
  Effect.gen(function* () {
    const { today } = yield* Office;
    const endings = yield* ConnectionSecrets.endings;
    return Array.map(yield* all, ({ state, ...one }) => {
      const secretEndsOn = endings.get(keyOf(one.what)) ?? null;
      const isDue = state === "good" && isEnding(secretEndsOn, today);
      return { ...one, state: isDue ? ("ending" as const) : state, secretEndsOn };
    });
  });

/** Something that tells whether a connection works. */
interface Sign {
  readonly at: DateTime.Utc;
  readonly trouble: string | null;
  /** How many milliseconds it took, if that is known. */
  readonly took: number | null;
}

const latest = (moments: ReadonlyArray<DateTime.Utc | null>): DateTime.Utc | null => {
  const known = Array.flatMap(moments, Array.fromNullishOr);
  return Array.isReadonlyArrayNonEmpty(known) ? Array.max(known, DateTime.Order) : null;
};

/** What the newest of some signs says: what is wrong, and when that was. Of two at once the first one counts. */
const toldBy = (signs: ReadonlyArray<Sign | null>): Pick<ConnectionView, "answered" | "trouble"> => {
  const known = Array.flatMap(signs, Array.fromNullishOr);
  if (!Array.isReadonlyArrayNonEmpty(known)) return { trouble: null, answered: null };
  const { at, took, trouble } = Array.reduce(known, known[0], (newest, sign) =>
    DateTime.isGreaterThan(sign.at, newest.at) ? sign : newest,
  );
  return { trouble, answered: { at, took } };
};

interface Moment {
  readonly of: string | null;
  readonly at: DateTime.Utc | null;
}

const momentOf = (moments: ReadonlyArray<Moment>, key: string): DateTime.Utc | null =>
  Option.match(
    Array.findFirst(moments, ({ of }) => of === key),
    { onNone: () => null, onSome: ({ at }) => at },
  );

/** The last test of each connection, and the last one that it has passed. */
const tests = Effect.gen(function* () {
  const { read } = yield* Database;
  const { connection, createdAt, id, took, trouble } = connectionTests;
  const all = yield* read
    .selectDistinctOn([connection], { of: connection, at: createdAt, trouble, took })
    .from(connectionTests)
    .orderBy(connection, sql`${id} desc`);
  const passed = yield* read
    .select({ of: connection, at: max(createdAt) })
    .from(connectionTests)
    .where(sql`${trouble} is null`)
    .groupBy(connection);
  return (one: Connection) => ({
    test: Option.getOrNull(Array.findFirst(all, ({ of }) => of === keyOf(one))),
    passedAt: momentOf(passed, keyOf(one)),
  });
});

/**
 * The last call of a module that tells whether it works, and the last one that went well. What a system refuses is an
 * answer: a card that is declined says nothing against the payment provider.
 */
const callsOf = Effect.fnUntraced(function* (module: ModuleName) {
  const { read } = yield* Database;
  const telling = yield* read.query.moduleLogs.findFirst({
    where: { module, OR: [{ failed: false }, { response: { like: "Unreachable:%" } }] },
    columns: { createdAt: true, failed: true, response: true, took: true },
    orderBy: { id: "desc" },
  });
  const good = yield* read.query.moduleLogs.findFirst({
    where: { module, failed: false },
    columns: { createdAt: true },
    orderBy: { id: "desc" },
  });
  const call: Sign | null =
    telling === undefined
      ? null
      : { at: telling.createdAt, trouble: telling.failed ? telling.response : null, took: telling.took };
  return { call, succeededAt: good?.createdAt ?? null };
});

type Tested = Effect.Success<typeof tests>;

/** The account at a module, which was set up. */
const standingOf = Effect.fnUntraced(function* (
  kind: AccountKind,
  { enabled, label, name }: ModuleView,
  tested: Tested,
) {
  const connection = { _tag: "Module", kind, name } as const;
  const { call, succeededAt } = yield* callsOf(name);
  const { passedAt, test } = tested(connection);
  const { answered, trouble } = toldBy([test, call]);
  return {
    what: { ...connection, label },
    state: enabled ? (trouble === null ? "good" : "failing") : "off",
    trouble,
    answered,
    succeededAt: latest([passedAt, succeededAt]),
  } satisfies Standing;
});

const isSetUp = ({ settings }: ModuleView) => settings !== null;

/** The accounts at modules of a kind. What was never set up is no connection yet. */
const modules = <E, R>(kind: AccountKind, list: Effect.Effect<ReadonlyArray<ModuleView>, E, R>, tested: Tested) =>
  Effect.flatMap(list, (views) =>
    Effect.forEach(Array.filter(views, isSetUp), (view) => standingOf(kind, view, tested)),
  );

const mails = (tested: Tested) =>
  Effect.map(
    MailAccounts.list,
    Array.map(({ address, departmentId, id, isOpen, readAt, sends, service, trouble: known }): Standing => {
      const connection = { _tag: "Mail", id } as const;
      const { passedAt, test } = tested(connection);
      const told = toldBy([test, readAt === null ? null : { at: readAt, trouble: null, took: null }]);
      const trouble = known ?? told.trouble;
      return {
        what: { ...connection, address, service: service._tag, sends, reads: departmentId !== null },
        // One that neither reads nor sends does nothing.
        state: departmentId === null && !sends ? "off" : isOpen ? (trouble === null ? "good" : "failing") : "waits",
        trouble,
        answered: told.answered,
        succeededAt: latest([passedAt, readAt]),
      };
    }),
  );

/** What came back the last time that wsctl tried to send something, for the hooks for which that did not arrive. */
const lastTroubles = Effect.gen(function* () {
  const { read } = yield* Database;
  const { attempts, hookId, status } = hookDeliveries;
  const found = yield* read
    .selectDistinctOn([hookId], { of: hookId, attempts, status })
    .from(hookDeliveries)
    .where(ne(attempts, []))
    .orderBy(hookId, desc(sql`${attempts} -> -1 ->> 'at'`));
  return (hook: HookId): string | null =>
    pipe(
      Array.findFirst(found, ({ of, status: ended }) => of === hook && ended !== "delivered"),
      Option.flatMap(({ attempts: all }) => Array.last(all)),
      Option.match({
        onNone: () => null,
        onSome: ({ answer, status: code }) => (code === null ? answer : `HTTP ${code}`),
      }),
    );
});

const hooks = Effect.gen(function* () {
  const { read } = yield* Database;
  const troubleOf = yield* lastTroubles;
  const delivered = yield* read
    .select({ of: hookDeliveries.hookId, at: max(hookDeliveries.createdAt) })
    .from(hookDeliveries)
    .where(eq(hookDeliveries.status, "delivered"))
    .groupBy(hookDeliveries.hookId);
  const sent = yield* read
    .select({ of: hookDeliveries.hookId, at: max(hookDeliveries.createdAt) })
    .from(hookDeliveries)
    .where(ne(hookDeliveries.status, "waiting"))
    .groupBy(hookDeliveries.hookId);
  const answeredAt = (id: string) => {
    const at = momentOf(sent, id);
    return at === null ? null : { at, took: null };
  };
  return Array.map(yield* Hooks.list, ({ enabled, failingSince, id, name, place }): Standing => {
    const trouble = troubleOf(id);
    return {
      what: { _tag: "Hook", id, name, channel: place.channel },
      // What was given up is known for longer than the attempts are kept.
      state: enabled ? (trouble === null && failingSince === null ? "good" : "failing") : "off",
      trouble,
      answered: answeredAt(id),
      succeededAt: momentOf(delivered, id),
    };
  });
});

const signIns = Effect.fnUntraced(function* (tested: Tested) {
  const { read } = yield* Database;
  const used = yield* read
    .select({ of: identities.providerId, at: max(identities.lastUsedAt) })
    .from(identities)
    .groupBy(identities.providerId);
  const { failedAt, providerId, trouble: said, workedAt } = identityProviderDays;
  const worked = yield* read
    .select({ of: providerId, at: max(workedAt) })
    .from(identityProviderDays)
    .groupBy(providerId);
  const failures = yield* read
    .selectDistinctOn([providerId], { of: providerId, at: failedAt, trouble: said })
    .from(identityProviderDays)
    .where(isNotNull(failedAt))
    .orderBy(providerId, desc(failedAt));
  const services = yield* read.query.identityProviders.findMany({
    columns: { id: true, kind: true, name: true, enabled: true },
    orderBy: { name: "asc" },
  });
  return Array.map(services, ({ enabled, id, kind, name }): Standing => {
    const connection = { _tag: "SignIn", id } as const;
    const { passedAt, test } = tested(connection);
    // People who are new have no account yet that could say when it was used.
    const usedAt = latest([momentOf(used, id), momentOf(worked, id)]);
    const { answered, trouble } = toldBy([
      test,
      usedAt === null ? null : { at: usedAt, trouble: null, took: null },
      ...Array.flatMap(failures, ({ at, of, trouble: words }) =>
        of === id && at !== null ? [{ at, trouble: words, took: null }] : [],
      ),
    ]);
    return {
      what: { ...connection, name, kind },
      state: enabled ? (trouble === null ? "good" : "failing") : "off",
      trouble,
      answered,
      succeededAt: latest([passedAt, usedAt]),
    };
  });
});

/** The programs in which people sign in from here. Nothing turns one off but deleting it. */
const applications = Effect.fnUntraced(function* (tested: Tested) {
  const used = yield* Applications.lastSignIns;
  return Array.map(yield* Applications.list, ({ id, name }): Standing => {
    const connection = { _tag: "Application", id } as const;
    const { passedAt, test } = tested(connection);
    const usedAt = momentOf(used, id);
    const { answered, trouble } = toldBy([test, usedAt === null ? null : { at: usedAt, trouble: null, took: null }]);
    return {
      what: { ...connection, name },
      state: trouble === null ? "good" : "failing",
      trouble,
      answered,
      succeededAt: latest([passedAt, usedAt]),
    };
  });
});

/** Those that need somebody come first, and the others in the order of their kinds. */
const urgency: Readonly<Record<ConnectionState, number>> = { failing: 0, waits: 1, ending: 2, good: 3, off: 3 };

/** Every connection that is set up, those first that need somebody. */
export const standing = Effect.gen(function* () {
  const tested = yield* tests;
  const all: ReadonlyArray<Standing> = [
    ...(yield* modules("gateway", Modules.gatewayList, tested)),
    ...(yield* modules("registrar", Modules.registrarList, tested)),
    ...(yield* mails(tested)),
    ...(yield* hooks),
    ...(yield* signIns(tested)),
    ...(yield* applications(tested)),
    ...(yield* modules("accessPoint", Modules.accessPointList, tested)),
    ...(yield* modules("authority", Modules.authorityList, tested)),
  ];
  return Array.sortWith(yield* withEnds(Effect.succeed(all)), ({ state }) => urgency[state], Order.Number);
});

/** What a connection is called. */
const nameIn = (language: Language, what: ConnectionView["what"]): string =>
  ConnectionView.fields.what.match(what, {
    Module: ({ label, name }) => Modules.labelOf(label, name, language),
    Mail: ({ address }) => address,
    Hook: ({ name }) => name,
    SignIn: ({ name }) => name,
    Application: ({ name }) => name,
  });

/** The connections in use for which somebody has to get another secret soon, or should have by now. */
export const ending = Effect.gen(function* () {
  const { today } = yield* Office;
  // Mostly there is none, and then nobody has to look how the connections are.
  const endings = yield* ConnectionSecrets.endings;
  if (!Array.some([...endings.values()], (endsOn) => isEnding(endsOn, today))) return [];
  const { language } = yield* officeWording;
  return Array.flatMap(yield* standing, ({ secretEndsOn: endsOn, state, what }) =>
    state !== "off" && isEnding(endsOn, today)
      ? [
          {
            connection: Connection.make(what),
            name: nameIn(language, what),
            endsOn,
            hasEnded: CalendarDate.isBefore(endsOn, today),
          },
        ]
      : [],
  );
});

/** How many need somebody. */
export const broken = Effect.map(standing, Array.countBy(needsSomebody));

/** How often it was so. */
export const often = (condition: SQL) => sql`count(*) filter (where ${condition})`.mapWith(Number);

/** The same of what is counted already. */
const oftenOf = (counts: AnyPgColumn, condition: SQL) =>
  sql`coalesce(sum(${counts}) filter (where ${condition}), 0)`.mapWith(Number);

/** A moment before some days up to today, wherever they begin. */
const before = (days: number) => Effect.map(Office, ({ now }) => DateTime.subtract(now, { days: days + 1 }));

/** A call that got no answer. */
export const isUnanswered = sql`(${moduleLogs.failed} and starts_with(${moduleLogs.response}, 'Unreachable:'))`;

/** How the asking went in some stretch of time. */
interface Stretch<When> {
  readonly when: When;
  readonly worked: number;
  readonly failed: number;
}

/**
 * How it went with each connection since a moment, in stretches such as days: calls and tests, and for a hook what was
 * sent.
 */
export const happened = Effect.fnUntraced(function* <When>(
  from: DateTime.Utc,
  stretchOf: (createdAt: AnyPgColumn) => SQL<When>,
) {
  const { read } = yield* Database;
  const callStretch = stretchOf(moduleLogs.createdAt).as("stretch");
  const calls = yield* read
    .select({
      of: moduleLogs.module,
      when: callStretch,
      worked: often(sql`not ${isUnanswered}`),
      failed: often(isUnanswered),
    })
    .from(moduleLogs)
    .where(gte(moduleLogs.createdAt, from))
    .groupBy(moduleLogs.module, callStretch);
  const testStretch = stretchOf(connectionTests.createdAt).as("stretch");
  const tried = yield* read
    .select({
      of: connectionTests.connection,
      when: testStretch,
      worked: often(sql`${connectionTests.trouble} is null`),
      failed: often(sql`${connectionTests.trouble} is not null`),
    })
    .from(connectionTests)
    .where(gte(connectionTests.createdAt, from))
    .groupBy(connectionTests.connection, testStretch);
  const sentStretch = stretchOf(hookDeliveries.createdAt).as("stretch");
  const sent = yield* read
    .select({
      of: hookDeliveries.hookId,
      when: sentStretch,
      worked: often(sql`${hookDeliveries.status} = 'delivered'`),
      failed: often(sql`${hookDeliveries.status} = 'failed'`),
    })
    .from(hookDeliveries)
    .where(gte(hookDeliveries.createdAt, from))
    .groupBy(hookDeliveries.hookId, sentStretch);

  return (what: Connection): ReadonlyArray<Stretch<When>> => [
    ...Array.filter(tried, ({ of }) => of === keyOf(what)),
    ...(what._tag === "Module" ? Array.filter(calls, ({ of }) => of === what.name) : []),
    ...(what._tag === "Hook" ? Array.filter(sent, ({ of }) => of === what.id) : []),
  ];
});

/** How each of the last days went. */
const counted = Effect.fnUntraced(function* (count: number) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const zone = DateTime.zoneToString(settings.timeZone);
  const of = yield* happened(
    yield* before(count),
    (createdAt) => sql<CalendarDate.CalendarDate>`${dayIn(createdAt, zone)}`,
  );
  const days = Array.makeBy(count, (index) => CalendarDate.addDays(today, index + 1 - count));
  const signedIn = yield* read
    .select({
      of: applicationDays.applicationId,
      when: applicationDays.day,
      worked: oftenOf(applicationDays.count, sql`${applicationDays.end} = 'done'`),
      failed: oftenOf(applicationDays.count, sql`${applicationDays.end} not in ('done', 'denied')`),
    })
    .from(applicationDays)
    .where(gte(applicationDays.day, CalendarDate.addDays(today, 1 - count)))
    .groupBy(applicationDays.applicationId, applicationDays.day);
  const answered = yield* read
    .select({
      of: identityProviderDays.providerId,
      when: identityProviderDays.day,
      worked: identityProviderDays.worked,
      failed: identityProviderDays.failed,
    })
    .from(identityProviderDays)
    .where(gte(identityProviderDays.day, CalendarDate.addDays(today, 1 - count)));
  const readings = yield* read
    .select({
      of: mailAccountDays.accountId,
      when: mailAccountDays.day,
      worked: mailAccountDays.worked,
      failed: mailAccountDays.failed,
    })
    .from(mailAccountDays)
    .where(gte(mailAccountDays.day, CalendarDate.addDays(today, 1 - count)));
  return (what: Connection): ReadonlyArray<ConnectionDay> => {
    const own = [
      ...(what._tag === "Mail" ? Array.filter(readings, ({ of: id }) => id === what.id) : []),
      ...of(what),
      ...(what._tag === "SignIn" ? Array.filter(answered, ({ of: id }) => id === what.id) : []),
      ...(what._tag === "Application" ? Array.filter(signedIn, ({ of: id }) => id === what.id) : []),
    ];
    return Array.map(days, (day) => {
      const then = Array.filter(own, ({ when }) => when === day);
      return {
        day,
        worked: Array.reduce(then, 0, (sum, { worked }) => sum + worked),
        failed: Array.reduce(then, 0, (sum, { failed }) => sum + failed),
      };
    });
  };
});

/** Every connection that is set up. */
export const list = Effect.gen(function* () {
  // The days that are shown go on by themselves.
  yield* beyond;
  const daysOf = yield* counted(daysShown.inList);
  return Array.map(yield* standing, (one): ConnectionView => ({ ...one, days: daysOf(one.what) }));
}).pipe(Effect.withSpan("Connections.list"));

/** How often an account was asked today, and how long it took to answer in the last days. */
const calledLately = Effect.fnUntraced(function* (module: ModuleName) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const isToday = sql`${dayIn(moduleLogs.createdAt, DateTime.zoneToString(settings.timeZone))} = ${today}`;
  const [found] = yield* read
    .select({
      calls: often(isToday),
      unanswered: often(sql`${isToday} and ${isUnanswered}`),
      took: avg(moduleLogs.took),
    })
    .from(moduleLogs)
    .where(and(eq(moduleLogs.module, module), gte(moduleLogs.createdAt, yield* before(daysShown.onPage))));
  const { calls = 0, took = null, unanswered = 0 } = found ?? {};
  return { today: { calls, unanswered }, took: took === null ? null : Math.round(Number(took)) };
});

/** How one of some connections is. */
const standingAt = <E, R>(connection: Connection, all: Effect.Effect<ReadonlyArray<Standing>, E, R>) =>
  asked(
    Effect.map(withEnds(all), (some) =>
      Option.getOrUndefined(Array.findFirst(some, ({ what }) => keyOf(what) === keyOf(connection))),
    ),
  );

/** How a connection does, as its page tells it. The days that are shown go on by themselves, so such an answer is not kept. */
const onPage = Effect.fnUntraced(function* <E, R>(
  connection: Connection,
  among: (tested: Tested) => Effect.Effect<ReadonlyArray<Standing>, E, R>,
) {
  yield* beyond;
  const tested = yield* tests;
  const daysOf = yield* counted(daysShown.onPage);
  const { test } = tested(connection);
  const now = yield* standingAt(connection, among(tested));
  return {
    ...Struct.pick(now, ["state", "trouble", "secretEndsOn", "succeededAt"]),
    days: daysOf(connection),
    test: test === null ? null : Struct.pick(test, ["at", "trouble", "took"]),
  };
});

/** What is known of some secrets, also of those of which nobody has noted anything. */
const secretsOf = (connection: Connection, names: ReadonlyArray<string>) =>
  Effect.map(ConnectionSecrets.of(connection), (known) =>
    Array.map(names, (name) =>
      Option.getOrElse(
        Array.findFirst(known, (one) => one.name === name),
        (): AccountSecret => ({ name, changedAt: null, changedBy: null, endsOn: null }),
      ),
    ),
  );

/** An account at a module of a plugin, whether or not it is set up. */
export const account = Effect.fn("Connections.account")(function* (kind: AccountKind, name: ModuleName) {
  yield* beyond;
  const view = yield* Modules.account(kind, name);
  if (!isSetUp(view)) return { account: view, standing: null } satisfies AccountConnection;
  const connection = { _tag: "Module", kind, name } as const;
  return {
    account: view,
    standing: {
      ...(yield* onPage(connection, (tested) => Effect.map(standingOf(kind, view, tested), Array.of))),
      ...(yield* calledLately(name)),
      secrets: yield* secretsOf(connection, view.secrets),
      formerUntil: yield* Modules.formerUntil(kind, name),
    },
  } satisfies AccountConnection;
});

/** The mails that came and went through an account today, and those of the last days that came back. */
const mailsThrough = Effect.fnUntraced(function* (id: MailAccountId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const zone = DateTime.zoneToString(settings.timeZone);
  const { accountId, createdAt, outcome } = incomingMails;
  const [arrived] = yield* read
    .select({ received: counting(), unread: often(inArray(outcome, [...unread])) })
    .from(incomingMails)
    .where(and(eq(accountId, id), gte(createdAt, yield* before(1)), sql`${dayIn(createdAt, zone)} = ${today}`));
  const [left] = yield* read
    .select({
      sent: often(sql`${dayIn(emailLogs.sentAt, zone)} = ${today}`),
      returned: often(isNotNull(emailLogs.returned)),
    })
    .from(emailLogs)
    .where(and(eq(emailLogs.accountId, id), gte(emailLogs.createdAt, yield* before(daysShown.onPage))));
  return {
    today: { received: arrived?.received ?? 0, unread: arrived?.unread ?? 0, sent: left?.sent ?? 0 },
    returned: left?.returned ?? 0,
  };
});

/** An account at a mail server. */
export const mail = Effect.fn("Connections.mail")(function* (id: MailAccountId) {
  yield* beyond;
  const connection = { _tag: "Mail", id } as const;
  const { account: view, dueAt } = yield* MailAccounts.view(id);
  const { address, sends, service } = view;
  const { records } = yield* Footing;
  return {
    account: view,
    standing: yield* onPage(connection, mails),
    secrets: yield* secretsOf(connection, isByConsent(service) ? ["secret", "grant"] : ["secret"]),
    dueAt,
    ...(yield* mailsThrough(id)),
    records: sends ? Option.getOrNull(yield* records(mailDomainOf(address))) : null,
  } satisfies MailConnection;
});

/** Who is told of what happens, and what of that has not arrived. */
export const hook = Effect.fn("Connections.hook")(function* (id: HookId) {
  yield* beyond;
  return {
    hook: yield* Hooks.view(id),
    standing: Struct.omit(yield* onPage({ _tag: "Hook", id }, () => hooks), ["test"]),
    undelivered: yield* Hooks.undelivered(id),
  } satisfies HookConnection;
});

/** A program in which people sign in from here. */
export const application = Effect.fn("Connections.application")(function* (id: ApplicationId) {
  yield* beyond;
  return {
    application: yield* Applications.view(id),
    standing: yield* onPage({ _tag: "Application", id }, applications),
    signIns: yield* Applications.signIns(id, daysShown.onPage),
  } satisfies ApplicationConnection;
});

/** A service with which people sign in here. */
export const signIn = Effect.fn("Connections.signIn")(function* (id: IdentityProviderId) {
  yield* beyond;
  const { read } = yield* Database;
  const { today } = yield* Office;
  const connection = { _tag: "SignIn", id } as const;
  const answers = yield* read.query.identityProviderDays.findFirst({
    where: { providerId: id, day: today },
    columns: { worked: true, failed: true },
  });
  return {
    provider: yield* Identities.providerOf(id),
    standing: yield* onPage(connection, signIns),
    secrets: yield* secretsOf(connection, ["secret"]),
    today: answers ?? { worked: 0, failed: 0 },
    alone: yield* SignInServices.alone(id),
  } satisfies SignInConnection;
});

const saves = {
  gateway: Payments.saveGateway,
  registrar: Modules.saveRegistrar,
  authority: Modules.saveAuthority,
  accessPoint: Modules.saveAccessPoint,
} as const;

/** Sets up an account, or changes it. */
export const save = Effect.fn("Connections.save")((kind: AccountKind, input: ModuleInput) => saves[kind](input));

/** Keeps what a test has shown. What the other system says against it is a finding, and no failure of the test. */
const kept = <E, R>(connection: Connection, trial: Effect.Effect<boolean, E | ModuleError, R>) =>
  Effect.gen(function* () {
    const [took, result] = yield* Effect.timed(Effect.result(trial));
    if (Result.isFailure(result)) {
      if (!Schema.is(ModuleError)(result.failure)) return yield* Effect.fail(result.failure);
      const detail = `${result.failure.reason}: ${result.failure.detail}`;
      yield* ConnectionTests.keep(connection, detail, took);
      return { _tag: "Fails", detail } satisfies ConnectionTrial;
    }
    if (!result.success) return { _tag: "Untried" } satisfies ConnectionTrial;
    yield* ConnectionTests.keep(connection, null, took);
    return { _tag: "Works" } satisfies ConnectionTrial;
  });

/** Tests a connection. A mail account that sends writes to whoever asks, and a hook is told of an event. */
export const test = Effect.fn("Connections.test")((connection: Connection) =>
  Connection.match(connection, {
    Module: ({ kind, name }) => kept(connection, inquiry(Modules.test(kind, name))),
    Mail: ({ id }) => kept(connection, Effect.as(inquiry(MailAccounts.test(id)), true)),
    Hook: ({ id }) => Effect.as(operation(Hooks.test(id)), { _tag: "Sent" } satisfies ConnectionTrial),
    SignIn: ({ id }) => kept(connection, Effect.as(inquiry(Identities.check(id)), true)),
    Application: ({ id }) => kept(connection, inquiry(Applications.check(id))),
  }),
);

/** Those that can be tested without anybody getting a mail or a message. */
const quiet = Effect.map(
  standing,
  Array.filterMap(({ state, what }) =>
    state === "off" || state === "waits" || what._tag === "Hook" ? Result.failVoid : Result.succeed(what),
  ),
);

/** How many `testAll` would test. */
export const testable = Effect.map(quiet, Array.length);

/** Tests all that are in use, without a mail or a message to anybody. Answers how many it has tested. */
export const testAll = Effect.gen(function* () {
  const trials = yield* Effect.forEach(
    yield* inquiry(quiet),
    (what) =>
      what._tag === "Mail"
        ? kept(what, Effect.as(inquiry(MailAccounts.check(what.id)), true))
        : test(Connection.make(what)),
    { concurrency: 4 },
  );
  return Array.countBy(trials, ({ _tag }) => _tag !== "Untried");
}).pipe(Effect.withSpan("Connections.testAll"));
