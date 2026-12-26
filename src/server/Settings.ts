/**
 * The rules of the operator, which are read as a whole and saved in parts. Each time that some of them become others,
 * there is a new version of all. What is not to hold yet waits in a draft, which all administrators share.
 */
import { and, desc, eq, inArray, lt, notExists, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Equal, flow, Option, Record, Schema, Struct } from "effect";

import type { AdminId } from "#domain/Ids";
import { isWithin } from "#domain/Network";
import { pageOf, size } from "#domain/Page";
import { departmentsIn, misfits } from "#domain/Settings";
import {
  type GuardedPublication,
  RuleName,
  RulesChange,
  type SettingsDraft,
  type SettingsVersion,
  type SettingsVersionFilter,
  type SettingsVersionView,
} from "#domain/SettingsVersions";

import { actingAdmin, Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Look from "./Look.ts";
import {
  asked,
  audit,
  decodeSettings,
  first,
  KeptSettings,
  known,
  Office,
  officeWording,
  settingsKey,
  storedSettings,
} from "./Operation.ts";
import * as PanelLinks from "./PanelLinks.ts";
import { verifyArea, verifyRegistrant } from "./Places.ts";
import * as Sessions from "./Sessions.ts";

const encode = Schema.encodeEffect(KeptSettings);
const decode = Schema.decodeUnknownEffect(KeptSettings);
const encodeSome = Schema.encodeEffect(RulesChange);
const decodeSome = Schema.decodeUnknownEffect(RulesChange);
type Written = Readonly<Partial<Record<RuleName, Schema.Json>>>;

const { departments, lookFiles, settingDrafts, settings, settingVersions } = tables;

/** The rules as they are now. */
export const view = Effect.map(Office, ({ settings: rules }) => rules);

/**
 * The rules as they are at this moment, which the operation may have begun before. Nobody else changes them meanwhile.
 */
const locked = Effect.gen(function* () {
  const writer = yield* Writer;
  const stored = yield* writer.select(storedSettings).from(settings).where(eq(settings.key, settingsKey)).for("update");
  return yield* decodeSettings(stored);
});

const store = Effect.fnUntraced(function* (rules: KeptSettings) {
  const writer = yield* Writer;
  const value = yield* Effect.orDie(encode(rules));
  yield* writer
    .insert(settings)
    .values({ key: settingsKey, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
  return value;
});

const differing = (some: Written, others: Written): ReadonlyArray<RuleName> =>
  Array.filter(RuleName.literals, (rule) => !Equal.equals(some[rule], others[rule]));

interface Waiting {
  readonly rule: RuleName;
  readonly value: Schema.Json;
}
const waiting = Writer.use((writer) =>
  writer.select({ rule: settingDrafts.rule, value: settingDrafts.value }).from(settingDrafts),
);
const together = (drafts: ReadonlyArray<Waiting>) =>
  Record.fromEntries(Array.map(drafts, ({ rule, value }) => [rule, value]));

/** Those that are to be as some rules are. */
const met = (drafts: ReadonlyArray<Waiting>, rules: Written) =>
  Array.map(
    Array.filter(drafts, ({ rule, value }) => Equal.equals(value, rules[rule])),
    Struct.get("rule"),
  );

const drop = Effect.fnUntraced(function* (some: ReadonlyArray<RuleName>) {
  if (Array.isReadonlyArrayEmpty(some)) return;
  const writer = yield* Writer;
  yield* writer.delete(settingDrafts).where(inArray(settingDrafts.rule, [...some]));
});

/**
 * Says the rules in another way, and answers how they were, as when amounts are in another currency. As that is no choice of an administrator, it makes no version. What waits and what was once said
 * the same means what it did.
 */
export const restate = Effect.fn("Settings.restate")(function* (
  modify: (settings: KeptSettings) => Effect.Effect<KeptSettings>,
) {
  const writer = yield* Writer;
  const before = yield* locked;
  const next = yield* modify(before);
  const written = yield* store(next);
  const was = yield* Effect.orDie(encode(before));
  if (Array.isReadonlyArrayEmpty(differing(was, written))) return before;
  /** The same in the other way, of rules that were kept elsewhere. */
  const said = (value: unknown) => decode(value).pipe(Effect.flatMap(modify), Effect.flatMap(encode), Effect.orDie);
  const drafts = yield* waiting;
  const wanted = yield* said({ ...was, ...together(drafts) });
  yield* Effect.forEach(
    drafts,
    ({ rule }) => writer.update(settingDrafts).set({ value: wanted[rule] }).where(eq(settingDrafts.rule, rule)),
    { discard: true },
  );
  const versions = yield* writer
    .select({ number: settingVersions.number, value: settingVersions.value })
    .from(settingVersions);
  yield* Effect.forEach(
    versions,
    ({ number, value }) =>
      Effect.flatMap(said(value), (rules) =>
        writer
          .update(settingVersions)
          .set({ value: Struct.pick(rules, RuleName.literals) })
          .where(eq(settingVersions.number, number)),
      ),
    { discard: true },
  );
  return before;
});

/** The same where nothing can go wrong. */
export const change = (modify: (settings: KeptSettings) => KeptSettings) => restate(flow(modify, Effect.succeed));

/** Refuses rules that newly name a department which is gone, as some that wait, or held once, may do. */
const staffed = Effect.fnUntraced(function* (before: KeptSettings, next: KeptSettings) {
  const writer = yield* Writer;
  const named = Array.difference(departmentsIn(next), departmentsIn(before));
  const there = yield* writer
    .select({ id: departments.id })
    .from(departments)
    .where(inArray(departments.id, [...named]));
  const gone = Array.difference(named, Array.map(there, Struct.get("id")));
  return yield* Array.isReadonlyArrayEmpty(gone) ? Effect.void : refuse("reference_missing");
});

/** A change of the rules, with areas of their countries in its addresses, and with files of the look that are there. */
const placed = Effect.fnUntraced(function* ({ companyAddress, domainContact, ...given }: RulesChange) {
  return {
    ...given,
    ...(yield* Look.named(given)),
    ...(companyAddress === undefined ? {} : { companyAddress: yield* verifyArea(companyAddress) }),
    ...(domainContact === undefined
      ? {}
      : { domainContact: domainContact === null ? null : yield* verifyRegistrant(domainContact) }),
  };
});

/** Why some rules cannot hold together, by the one that people would change. */
const unfitting = {
  terminateAfter: "termination_before_suspension",
  invoiceNumbers: "numbers_alike",
  untaxedReason: "exemption_unexplained",
} as const;
const verified = (rules: KeptSettings) =>
  Option.match(Array.head(misfits(rules)), {
    onNone: () => Effect.void,
    onSome: ({ rule }) => refuse(unfitting[rule]),
  });

/** The number of the version that holds. The first one is made with the installation. */
const latest = Effect.gen(function* () {
  const writer = yield* Writer;
  const { number } = yield* known(
    first(
      writer
        .select({ number: settingVersions.number })
        .from(settingVersions)
        .orderBy(desc(settingVersions.number))
        .limit(1),
    ),
  );
  return number;
});

/** Keeps the rules as they are now as a version, in which those are others than before. */
export const keep = Effect.fnUntraced(function* (
  value: Written,
  { author, note = "", rules = [] }: { author: AdminId | null; note?: string; rules?: ReadonlyArray<RuleName> },
) {
  const writer = yield* Writer;
  const { now: publishedAt } = yield* Office;
  const { number } = yield* known(
    first(
      writer
        .insert(settingVersions)
        .values({
          number: sql`(select coalesce(max(${settingVersions.number}), 0) + 1 from ${settingVersions})`,
          value: Struct.pick(value, RuleName.literals),
          rules: [...rules],
          note,
          adminId: author,
          publishedAt,
        })
        .returning({ number: settingVersions.number }),
    ),
  );
  return number;
});

/** The rules that say how long people stay signed in. */
const lifetimes: ReadonlyArray<RuleName> = [
  "customerIdleHours",
  "customerSessionDays",
  "staffIdleMinutes",
  "staffSessionHours",
];

/** Saves some of the rules, or all, which makes a version if any is another than before. The log names those. */
export const save = Effect.fn("Settings.save")(function* ({ note = "", ...given }: GuardedPublication) {
  const { format, messages } = yield* officeWording;
  const now = yield* locked;
  const before = yield* Effect.orDie(encode(now));
  const next = { ...now, ...(yield* placed(given)) };
  yield* verified(next);
  yield* staffed(now, next);
  const after = yield* store(next);
  const changed = differing(before, after);
  if (Array.isReadonlyArrayEmpty(changed)) return yield* latest;
  // Whoever is not there could not take it back.
  const { ip } = columns(yield* Actor);
  const isAway = Array.isReadonlyArrayNonEmpty(next.staffNetworks) && !isWithin(next.staffNetworks, ip);
  if (Array.contains(changed, "staffNetworks") && isAway) return yield* refuse("staff_networks_without_own");
  const number = yield* keep(after, { author: yield* actingAdmin, rules: changed, note });
  // What is now as it was to be does not wait any more.
  yield* drop(met(yield* waiting, after));
  if (Array.isReadonlyArrayNonEmpty(Array.intersection(changed, lifetimes))) yield* Sessions.shorten(next);
  const names = Array.map(changed, (rule) => messages.settings.setting[rule].label);
  if (Array.contains(changed, "panelLinks")) yield* PanelLinks.renewAll;
  yield* audit({ _tag: "RecordSaved", record: "settings", name: format.list(names) });
  return number;
});

/**
 * Has some of the rules wait in the draft, where they change nothing yet. So the log says nothing of it, and the
 * draft itself who wanted what. A rule that is to be as it is already leaves the draft.
 */
export const draft = Effect.fn("Settings.draft")(function* (given: RulesChange) {
  const writer = yield* Writer;
  const { now: changedAt } = yield* Office;
  const current = yield* Effect.orDie(Effect.flatMap(locked, encode));
  const wanted = yield* Effect.orDie(encodeSome(yield* placed(given)));
  const who = yield* actingAdmin;
  const asBefore = met(yield* waiting, wanted);
  yield* drop(Array.filter(RuleName.literals, (rule) => Equal.equals(wanted[rule], current[rule])));
  const rows = Array.map(
    Array.filter(differing(wanted, current), (rule) => wanted[rule] !== undefined && !Array.contains(asBefore, rule)),
    (rule) => ({ rule, value: wanted[rule], adminId: who, changedAt }),
  );
  if (Array.isReadonlyArrayEmpty(rows)) return;
  yield* writer
    .insert(settingDrafts)
    .values(rows)
    .onConflictDoUpdate({
      target: settingDrafts.rule,
      set: { value: sql`excluded.value`, adminId: who, changedAt },
    });
});

/** Forgets the files of the look that no version and no draft names, but for those that were just sent. */
export const forgetFiles = Effect.gen(function* () {
  // Nobody has a rule name one of them meanwhile.
  yield* locked;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { createdAt, id, kind } = lookFiles;
  const names = (file: SQL) => sql`${file} ->> 'id' = ${id}::text`;
  yield* writer.delete(lookFiles).where(
    and(
      lt(createdAt, DateTime.subtractDuration(now, Duration.days(1))),
      notExists(
        writer
          .select()
          .from(settingVersions)
          .where(names(sql`${settingVersions.value} -> ${kind}`)),
      ),
      notExists(
        writer
          .select()
          .from(settingDrafts)
          .where(and(eq(settingDrafts.rule, kind), names(sql`${settingDrafts.value}`))),
      ),
    ),
  );
}).pipe(Effect.withSpan("Settings.forgetFiles"));

/** Takes one rule out of the draft, or all. */
export const undo = Effect.fn("Settings.undo")(function* (rule: RuleName | null) {
  yield* drop(rule === null ? RuleName.literals : [rule]);
});

const admin = { columns: { name: true } } as const;

/** What waits, and who wanted it. */
export const drafted = Effect.gen(function* () {
  const { read } = yield* Database;
  const rows = yield* read.query.settingDrafts.findMany({
    with: { admin },
    orderBy: { changedAt: "desc", rule: "asc" },
  });
  return {
    rules: yield* Effect.orDie(decodeSome(together(rows))),
    changes: Array.map(rows, ({ admin: by, changedAt, rule }) => ({
      rule,
      changedAt,
      admin: by?.name ?? null,
    })),
  } satisfies SettingsDraft;
}).pipe(Effect.withSpan("Settings.drafted"));

/** The rules as they would be if the draft held. */
export const proposed = Effect.gen(function* () {
  const { read } = yield* Database;
  const written = yield* Effect.orDie(Effect.flatMap(view, encode));
  const drafts = yield* read.select({ rule: settingDrafts.rule, value: settingDrafts.value }).from(settingDrafts);
  return yield* Effect.orDie(decode({ ...written, ...together(drafts) }));
}).pipe(Effect.withSpan("Settings.proposed"));

type Row = Omit<typeof settingVersions.$inferSelect, "adminId" | "value"> & {
  readonly admin: { readonly name: string } | null;
};
const versionOf = ({ admin: by, note, number, publishedAt, rules }: Row): SettingsVersion => ({
  number,
  note,
  rules,
  publishedAt,
  admin: by?.name ?? null,
});

const newestFirst = {
  with: { admin },
  columns: { value: false, adminId: false },
  orderBy: { number: "desc" },
} as const;

/** All versions, the newest first. */
export const versions = Effect.fn("Settings.versions")(function* ({ before }: typeof SettingsVersionFilter.Type) {
  const { read } = yield* Database;
  const found = yield* read.query.settingVersions.findMany({
    ...newestFirst,
    ...(before === undefined ? {} : { where: { number: { lt: before } } }),
    limit: size + 1,
  });
  return pageOf(Array.map(found, versionOf));
});

/** The version that holds now. */
export const newest = Effect.gen(function* () {
  const { read } = yield* Database;
  return versionOf(yield* known(read.query.settingVersions.findFirst(newestFirst)));
});

/** The rules as they were the last time that something held of them, if it ever did. */
export const lastWith = Effect.fn("Settings.lastWith")(function* (holds: (rules: KeptSettings) => boolean) {
  const { read } = yield* Database;
  const rows = yield* read.query.settingVersions.findMany({ columns: { value: true }, orderBy: { number: "desc" } });
  return Array.findFirst(yield* Effect.orDie(Effect.forEach(rows, ({ value }) => decode(value))), holds);
});

/** One version with all of its rules. */
export const version = Effect.fn("Settings.version")(function* (number: number) {
  const { read } = yield* Database;
  const row = yield* asked(read.query.settingVersions.findFirst({ where: { number }, with: { admin } }));
  const [previous, next] = yield* Effect.all([
    read.query.settingVersions.findFirst({ where: { number: number - 1 }, columns: { value: true } }),
    read.query.settingVersions.findFirst({ where: { number: number + 1 }, columns: { publishedAt: true } }),
  ]);
  const before: RulesChange = Struct.pick(yield* Effect.orDie(decode(previous?.value ?? row.value)), row.rules);
  return {
    ...versionOf(row),
    until: next?.publishedAt ?? null,
    values: yield* Effect.orDie(decode(row.value)),
    before,
  } satisfies SettingsVersionView;
});
