import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Effect, HashSet, Option, pipe, Predicate, Record, Schema, String, Struct } from "effect";

import * as CustomerTexts from "#customer/Texts";
import { Activity, DomainAction, RecordKind, ServiceAction } from "#domain/Activity";
import { CalendarDate } from "#domain/CalendarDate";
import { CampaignStatus } from "#domain/Campaigns";
import { CreditReason } from "#domain/Credit";
import { PostponableTask } from "#domain/DailySchedule";
import { DisputeState } from "#domain/Disputes";
import { Rule } from "#domain/Errors";
import { HoldKind } from "#domain/Hold";
import { Task } from "#domain/Job";
import { Language } from "#domain/Language";
import { Money } from "#domain/Money";
import { PayoutSource } from "#domain/Payouts";
import { DeliveryState } from "#domain/Peppol";
import { StatementRhythm } from "#domain/Statements";
import { FileKind } from "#domain/Stores";
import { Suspension } from "#domain/Suspension";
import { Term } from "#domain/Terms";
import { CountryCode, HostName } from "#domain/Text";
import {
  CancelKind,
  CancelReason,
  CustomerStatus,
  DocumentKind,
  DomainExtra,
  Guessed,
  PlanState,
  QueueKind,
  NewsChoice,
} from "#domain/Vocabulary";
import { catalogs } from "#localization/Catalogs";
import * as Format from "#localization/Format";
import { categories } from "#localization/Plural";

const id = "0192f0c1-2b3c-7d4e-8f5a-6b7c8d9e0f1a";
const money = { amount: 123_450, currency: { code: "EUR", decimals: 2 } };

/** What each field may hold. Fields with the same name mean the same. */
const samples: Readonly<Record<string, ReadonlyArray<Schema.Json>>> = {
  account: [{ holder: "Ada Lovelace", ending: "3000" }, "DE02120300000000202051"],
  action: [...ServiceAction.literals, ...DomainAction.literals],
  about: [{ _tag: "Order", id }],
  added: [1, 1200, [{ _tag: "A", host: "www", ttl: 3600, address: "203.0.113.2" }]],
  addon: ["Backups"],
  address: ["info@example.org"],
  affiliate: ["Grace Hopper"],
  amount: [money],
  cause: CancelReason.literals,
  checks: [["web"], ["web", "mail"]],
  correction: [null, { kind: "credit_note", number: "CN-9" }],
  count: [1, 1200],
  domains: [1, 7],
  prefix: ["SPRING"],
  billable: ["Security check"],
  cost: [null, { before: money, after: { ...money, amount: 200_000 } }],
  backup: ["wsctl-20261221T030000Z"],
  before: [24_000],
  at: ["2026-03-31T16:00:00.000Z"],
  as: ["Grace Hopper"],
  by: ["INV-2049"],
  changes: [[{ field: "department", from: "Desk", to: "Sales" }], [{ field: "dueOn", from: null, to: "1 Mar 2026" }]],
  country: ["FI"],
  customers: [1, 1200],
  choice: NewsChoice.literals,
  closesOn: ["2026-03-01"],
  day: ["2026-03-01"],
  description: ["Moving the mailboxes"],
  device: [
    { browser: "Firefox", system: "Windows" },
    { browser: null, system: "iOS" },
    { browser: null, system: null },
  ],
  document: DocumentKind.literals,
  domain: ["xn--bcher-kva.example"],
  due: ["2026-03-01"],
  dueOn: ["2026-03-01", null],
  email: ["ada@example.org"],
  endsAt: ["2026-03-31T18:00:00.000Z", null],
  endsOn: ["2026-03-01"],
  erasesOn: ["2026-04-01", null],
  entries: [1, 1200],
  every: [null, ...StatementRhythm.literals],
  extensions: [1, 340],
  extra: DomainExtra.literals,
  file: ["offer.pdf"],
  failures: [0, 1, 7],
  fileKind: FileKind.literals,
  files: [1, 250],
  fingerprint: ["5E:2A:9C:01:7B:D4:33:F8:0E:6C:A1:95:4B:27:C8:D0:13:9F:62:AE:70:B5:0D:48:E9:36:1C:84:F7:5A:2B:C3"],
  fee: [money],
  field: ["Old panel"],
  fields: [["Domain", "Operating system"]],
  from: ["Lena Brandt", null],
  gateway: ["Stripe"],
  matter: [{ _tag: "Service", id }],
  methods: [["Visa 4242", "DE89 3000"]],
  mayChange: [true, false],
  matters: [[{ _tag: "Invoice", id }]],
  method: ["Visa •••• 4242", ""],
  group: ["Agencies", null],
  guessed: Guessed.literals,
  hold: HoldKind.literals,
  hook: ["Bookkeeping"],
  reports: ["Income, Aged receivables"],
  into: ["TCK-9"],
  invoice: ["INV-2041"],
  invoices: ["INV-2041, INV-2042"],
  keepDays: [14],
  kind: [...CancelKind.literals, ...PayoutSource.literals, ...QueueKind.literals],
  isAutomatic: [true, false],
  isRight: [true, false],
  isSubmitted: [true, false],
  label: ["Visa 4242", null],
  labels: [["Called", "Waits for papers"], []],
  language: Language.literals,
  languages: [["de"], ["en", "zh-Hant"]],
  limit: [null, money],
  list: ["Move of a website"],
  merged: [["TCK-1", "TCK-2"]],
  madeAt: ["2026-03-01", "2026-03-31T16:00:00.000Z"],
  minutes: [1, 105],
  name: ["Example"],
  names: ["example.com, backup"],
  needs: [["billing", "customers.change"]],
  network: ["203.0.113.0/24"],
  note: ["Goodwill"],
  notices: [[], ["new_browser", "wrong_tries"]],
  of: ["Services", "Domains"],
  number: ["CN-9"],
  on: [true, false],
  order: ["ORD-17"],
  owner: ["Grace Hopper"],
  parts: [
    ["billing", "mails"],
    ["company", "language"],
  ],
  payer: [null, "Charles Babbage"],
  payment: ["pi_1"],
  permissions: [["billing", "orders"]],
  pricesFollowed: [true, false],
  project: ["Website relaunch"],
  projectTask: ["Design"],
  purpose: ["Invoice"],
  quantity: [3],
  quote: ["QUO-3"],
  rate: [25_500],
  reason: ["insufficient funds"],
  recipient: [null, "ann@example.com"],
  record: RecordKind.literals,
  reference: ["ch_9"],
  refund: ["re_5"],
  registrar: ["Namecheap"],
  removed: [[], [{ _tag: "CNAME", host: "www", ttl: 3600, target: "example.org" }]],
  rule: ["Left alone"],
  rules: [1, 31],
  secret: ["API key"],
  sender: ["bo@example.net"],
  server: ["One"],
  sessions: [1, 3],
  service: ["example.org"],
  services: [1, 75],
  shared: [true, false],
  size: [52_428_800],
  source: ["old-system"],
  span: [{ from: "2026-01-01", until: "2026-03-31" }],
  status: [...CustomerStatus.literals, ...CampaignStatus.literals],
  sticky: [true, false],
  store: [null, "Copies"],
  step: ["Order both"],
  // Some states are of several kinds, and each is given once.
  state: Array.dedupe([...PlanState.literals, ...DisputeState.literals, ...DeliveryState.literals]),
  subject: ["Maintenance"],
  task: Array.dedupe([...Task.literals, ...PostponableTask.literals]),
  tasks: [null, ["remind"], ["invoice", "charge"]],
  term: Term.literals,
  startsAt: ["2026-03-31T16:00:00.000Z"],
  startsOn: ["2026-03-31"],
  text: ["Store"],
  ticket: ["TCK-8"],
  tickets: [["TCK-8"], ["TCK-8", "TCK-9"]],
  to: ["Aoi Tanaka"],
  title: ["Contract 2026"],
  todo: ["Renew the contract"],
  total: [money],
  until: ["2026-03-31", null],
  ways: [[], ["password", "totp"]],
  where: [null, "sftp://backups@backup.example:22/wsctl"],
  month: ["2026-11-01"],
  words: [null, "One mail a month"],
};

const valuesOf = (field: string): ReadonlyArray<Schema.Json> =>
  String.endsWith("Id")(field) ? [id] : Option.getOrElse(Record.get(samples, field), () => []);

/** Every entry that the samples make for a case. */
const entriesOf = (tag: string, fields: ReadonlyArray<string>): ReadonlyArray<Readonly<Record<string, Schema.Json>>> =>
  Array.reduce(
    Array.filter(fields, (field) => field !== "_tag"),
    [{ _tag: tag }] as ReadonlyArray<Readonly<Record<string, Schema.Json>>>,
    (entries, field) =>
      Array.flatMap(entries, (entry) => Array.map(valuesOf(field), (value) => ({ ...entry, [field]: value }))),
  );

const entries = <S extends Schema.Top & { readonly DecodingServices: never }>(
  union: S & { readonly cases: Readonly<Record<string, { readonly fields: object }>> },
): ReadonlyArray<S["Type"]> =>
  pipe(
    Record.toEntries(union.cases),
    Array.flatMap(([tag, { fields }]) => {
      // As the database keeps them.
      const read = Schema.decodeUnknownOption(Schema.toCodecJson(union));
      const decoded = Array.map(entriesOf(tag, Struct.keys(fields)), (entry) => read(entry));
      assert.isNotEmpty(Array.getSomes(decoded), `${tag} has no sample`);
      return Array.getSomes(decoded);
    }),
  );

/** Fields that a text says in words of its own, or that only refer to a record. */
const inWords = HashSet.make(
  "_tag",
  "action",
  "cause",
  "checks",
  "choice",
  "day",
  "document",
  "every",
  "extra",
  "fileKind",
  "guessed",
  "hold",
  "kind",
  "language",
  "languages",
  "needs",
  "notices",
  "of",
  "parts",
  "permissions",
  "purpose",
  "record",
  "state",
  "status",
  "task",
  "tasks",
  "term",
  "ways",
);

/** What a reader must find of an entry in its text. */
const factsOf = (entry: object, format: Format.Format): ReadonlyArray<string> =>
  pipe(
    Record.toEntries({ ...entry }),
    Array.filter(([field]) => !(HashSet.has(inWords, field) || String.endsWith("Id")(field))),
    Array.flatMap(([field, value]) =>
      Schema.is(Money)(value)
        ? [format.money(value)]
        : field === "domain" && Schema.is(HostName)(value)
          ? [format.host(value)]
          : field === "country" && Schema.is(CountryCode)(value)
            ? [format.country(value)]
            : Schema.is(CalendarDate)(value)
              ? [field === "month" ? format.month(value) : format.day(value)]
              : Predicate.isString(value)
                ? [value]
                : Schema.is(Schema.Array(Schema.String))(value)
                  ? value
                  : [],
    ),
  );

/** How much room a name takes, in letters. One of East Asia is as wide as two others. */
const widthOf = (name: string) => String.replaceAll(/[\u3000-\u9FFF]/gu, "  ")(name).length;

describe("Catalogs", () => {
  it("have the plural forms that CLDR knows", () => {
    for (const language of Language.literals) {
      const { pluralCategories } = new Intl.PluralRules(language).resolvedOptions();
      assert.sameMembers([...categories[language]], pluralCategories, language);
    }
  });

  it("leave no refusal in English", () => {
    for (const language of Language.literals) {
      if (language === "en") continue;
      const left = Array.filter(Rule.literals, (rule) => catalogs[language].rule[rule] === catalogs.en.rule[rule]);
      assert.deepStrictEqual(left, [], language);
    }
  });

  it.effect("name the areas for customers in what the navigation of a phone has room for", () =>
    Effect.gen(function* () {
      const tooLong = yield* Effect.forEach(Language.literals, (language) =>
        Effect.map(Effect.promise(CustomerTexts.load[language]), ({ texts }) =>
          Array.filter(Record.values(texts.frame.areas), (name) => widthOf(name) > 12),
        ),
      );
      assert.deepStrictEqual(Array.flatten(tooLong), []);
    }),
  );

  it("tell every fact of an entry, and each kind of entry differently", () => {
    for (const language of Language.literals) {
      const format = Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) });
      const activity = catalogs[language].activity(format);
      const credit = catalogs[language].credit(format);
      const lists = [
        Array.map(entries(Activity), (entry) => ({ entry, text: Activity.match(entry, activity) })),
        Array.map(entries(CreditReason), (entry) => ({ entry, text: CreditReason.match(entry, credit) })),
        Array.map(entries(Suspension), (entry) => ({
          entry,
          text: Suspension.match(entry, catalogs[language].suspension),
        })),
      ];
      for (const told of lists) {
        for (const { entry, text } of told) {
          for (const fact of factsOf(entry, format)) assert.include(text, fact, `${language} ${entry._tag}`);
        }
        const texts = Array.map(told, Struct.get("text"));
        assert.deepStrictEqual(texts, Array.dedupe(texts), language);
      }
    }
  });
});
