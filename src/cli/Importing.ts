/**
 * The command `import`: it takes over the records of another system from a folder with CSV files, or tries to. The folder
 * is what is worked on: the plan lies in it as well, and what was refused is written into another one, from which the
 * import can go on.
 */
import { Array, Config, Console, Effect, FileSystem, Match, Option, Path, Record, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import {
  type ImportEntry,
  type ImportFault,
  ImportFile,
  type ImportKind,
  type ImportMode,
  ImportPlan,
  type ImportProblem,
  type ImportRemark,
  ImportReport,
} from "#domain/Imports";
import type { Money } from "#domain/Money";
import { catalogs } from "#localization/Catalogs";
import { common } from "#localization/catalogs/en/common";
import type { Format } from "#localization/Format";
import * as Csv from "#server/Csv";
import { explained } from "#server/http/Elsewhere";
import * as Imports from "#server/Imports";
import { type Files, refusedIn } from "#server/imports/Reading";
import * as Sample from "#server/imports/Sample";
import * as Whmcs from "#server/imports/Whmcs";
import * as Installations from "#server/Installations";
import { isRefusal } from "#server/modules/ModuleError";

import { answer, format, json, table } from "./Answering.ts";
import { codes, Ended } from "./Ending.ts";

const planName = "import.json";
const nameOf = (file: ImportFile) => `${file}.csv`;

/** What one record of each kind is called. */
const nouns: Readonly<Record<ImportKind, string>> = {
  customers: "customer",
  contacts: "contact",
  services: "service",
  domains: "domain",
  invoices: "invoice",
  payments: "payment",
  tickets: "ticket",
  messages: "message",
};

const faultText = (fault: ImportFault, words: Format): string => {
  const money = (amount: Money) => words.money(amount);
  return Match.valueTags(fault, {
    NotUtf8: () => "The file is not in UTF-8. Save it as “CSV UTF-8”.",
    Unreadable: () => "The file cannot be read from here on. Look at the quotes and at how many fields the line has.",
    NoColumn: () => "The file lacks this column. The plan can say what it is called there.",
    TwoColumns: () => "Two columns have this name.",
    Field: ({ problem }) => Match.valueTags(problem, common.problem(words)),
    Unassigned: ({ value }) =>
      `There is no “${value}” here. Set it up first, or say in ${planName} what stands for it here.`,
    Twice: ({ value }) => `Another line has “${value}” as well.`,
    Taken: ({ value }) => `“${value}” is there already, and did not come from that system.`,
    NoRecord: ({ id, kind }) => `The ${nouns[kind]} ${id} is not in the files and was not taken over before.`,
    Dependent: ({ id, kind }) => `The ${nouns[kind]} ${id}, to which it belongs, is refused.`,
    Gone: ({ id }) => `The record ${id}, to which it belongs, was deleted here.`,
    OfAnother: ({ id, kind }) => `The ${nouns[kind]} ${id} is of another customer.`,
    Sum: ({ expected, found }) => `It should come to ${money(expected)}, but comes to ${money(found)}.`,
    Settled: () => "It is not paid, though nothing is left to pay for it.",
    Silent: () => "The ticket has no message that its customer sees.",
    NoRegistrant: () => "The customer has no address or no telephone number, without which nobody can have a domain.",
    Rule: ({ rule }) => catalogs.en.rule[rule],
  });
};

const remarkText = (remark: ImportRemark, words: Format): string =>
  Match.valueTags(remark, {
    LeftOut: ({ column }) => `What stands in “${column}” means nothing here, and is left out.`,
    NoAddress: () => "The address lacks its country or its first line, and is left out.",
    Unexplained: ({ amount }) => `${words.money(amount)} of it was paid in a way of which the files say nothing.`,
    Unallotted: ({ amount }) => `${words.money(amount)} of it goes to no invoice.`,
    NoLines: () => "It has no lines, so it gets one with its total.",
    Unbilled: ({ since }) =>
      `It is paid until ${words.day(since)} and has no unpaid invoice. The next daily work will invoice it.`,
  });

const placeOf = ({ column, file, line }: ImportProblem): string =>
  `${nameOf(file)}:${line}${column === null ? "" : ` ${column}`}`;

/** The words of a list, without those that say nothing. */
const some = (
  parts: ReadonlyArray<readonly [count: number, word: string]>,
  { number }: Format,
  between: string,
): string =>
  Array.join(
    Array.flatMap(parts, ([count, word]) => (count === 0 ? [] : [`${number(count)} ${word}`])),
    between,
  );

/** So many lines are read at the command line. The files that `--report` asks for have all of them. */
const most = 50;

const shortened = (lines: ReadonlyArray<string>, { number }: Format): ReadonlyArray<string> =>
  lines.length <= most
    ? lines
    : [
        ...Array.take(lines, most),
        `… and ${number(lines.length - most)} more. The option --report writes all of them.`,
      ];

const endingOf = ({ counts, faults, isDone, isPartial, isTrial, source }: ImportReport): string => {
  const isWhole = Array.isReadonlyArrayEmpty(faults) && Array.every(counts, ({ refused }) => refused === 0);
  if (isDone) return `Everything${isWhole ? "" : " else"} was taken over from ${source}.`;
  if (!Array.isReadonlyArrayEmpty(faults)) return "Nothing was taken over, as the files cannot be read as they are.";
  if (!isWhole && !isPartial) {
    return "Nothing was taken over, as something is refused. Correct it, or leave it out with --leave-out.";
  }
  if (isTrial) return "Nothing was taken over, as this was only a trial.";
  return "Nothing is new, so nothing was taken over.";
};

const reportText = Effect.fnUntraced(function* (report: ImportReport) {
  const words = yield* format;
  const { counts, entries, faults, ignored, numbers, sums } = report;
  const problems = [...faults, ...Array.flatMap(entries, (entry) => entry.problems)];
  const remarks = Array.flatMap(entries, ({ id, kind, remarks: all }) =>
    Array.map(all, (remark) => `! ${nouns[kind]} ${id}: ${remarkText(remark, words)}`),
  );
  const counted = Array.flatMap(counts, ({ added, changed, known, kind, refused }) => {
    const text = some(
      [
        [added, "new"],
        [known, "as before"],
        [changed, "different there now"],
        [refused, "refused"],
      ],
      words,
      ", ",
    );
    return text === "" ? [] : [[kind, text] as const];
  });
  const summed = Array.map(
    sums,
    ({ here, of, there }) => [of, `${words.money(there)} there, ${words.money(here)} here`] as const,
  );
  return Array.join(
    [
      ...shortened(
        Array.map(problems, (problem) => `✗ ${placeOf(problem)}: ${faultText(problem.fault, words)}`),
        words,
      ),
      ...shortened(remarks, words),
      ...Array.map(ignored, ({ column, file }) => `! ${nameOf(file)}: nothing is read from the column “${column}”.`),
      ...(Array.isReadonlyArrayEmpty(counted) ? [] : [table(counted)]),
      ...(Array.isReadonlyArrayEmpty(summed) ? [] : [table(summed)]),
      ...Array.map(numbers, ({ document, written }) => `The next ${document} gets the number ${written}.`),
      endingOf(report),
    ],
    "\n",
  );
});

/** Writes files that hold what customers have said and paid, so that nobody else on the machine reads them. */
const writeFolder = Effect.fnUntraced(function* (folder: string, files: Readonly<Record<string, Uint8Array>>) {
  const { chmod, makeDirectory, writeFile } = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* makeDirectory(folder, { recursive: true });
  yield* chmod(folder, 0o700);
  yield* Effect.forEach(
    Record.toEntries(files),
    ([name, content]) =>
      writeFile(path.join(folder, name), content, { flag: "wx", mode: 0o600 }).pipe(
        Effect.catchReason("PlatformError", "AlreadyExists", () =>
          Effect.fail(
            new Ended({
              code: codes.refused,
              says: `${path.join(folder, name)} is there already. Choose another folder.`,
            }),
          ),
        ),
      ),
    { discard: true },
  );
});

/** The plan, written so that people can go on with it. */
const PlanText = Schema.fromJsonString(Schema.toEncoded(ImportPlan), { space: 2 });

/** Writes a folder that an import can start from. */
export const writeInto = Effect.fnUntraced(function* (folder: string, plan: typeof ImportPlan.Encoded, files: Files) {
  const tables = Record.fromEntries(
    Array.flatMap(ImportFile.literals, (file) => {
      const bytes = files[file];
      return bytes === undefined ? [] : [[nameOf(file), bytes] as const];
    }),
  );
  const text = yield* Effect.orDie(Schema.encodeEffect(PlanText)(plan));
  yield* writeFolder(folder, { ...tables, [planName]: new TextEncoder().encode(`${text}\n`) });
});

const readPlan = Effect.fnUntraced(function* (folder: string) {
  const { exists, readFileString } = yield* FileSystem.FileSystem;
  const at = (yield* Path.Path).join(folder, planName);
  if (!(yield* exists(at))) {
    return yield* new Ended({
      code: codes.usage,
      says: `${at} is missing. It names at least the other system: {"source": "old-system"}`,
    });
  }
  return yield* Schema.decodeEffect(Schema.fromJsonString(ImportPlan))(yield* readFileString(at)).pipe(
    Effect.mapError(({ message }) => new Ended({ code: codes.refused, says: `${at} cannot be used: ${message}` })),
  );
});

const readFiles = Effect.fnUntraced(function* (folder: string) {
  const { exists, readFile } = yield* FileSystem.FileSystem;
  const { join } = yield* Path.Path;
  const found = yield* Effect.filter(ImportFile.literals, (file) => exists(join(folder, nameOf(file))));
  if (Array.isReadonlyArrayEmpty(found)) {
    return yield* new Ended({
      code: codes.usage,
      says: `There is no ${Array.join(Array.map(ImportFile.literals, nameOf), ", ")} in ${folder}. The command \`wsctl import sample\` writes some to go on from.`,
    });
  }
  const files = yield* Effect.forEach(found, (file) =>
    Effect.map(readFile(join(folder, nameOf(file))), (bytes) => [file, bytes] as const),
  );
  return Record.fromEntries(files) satisfies Files;
});

/** Every record with what became of it, and what was refused in files that can be corrected and taken over. */
const writeReport = Effect.fnUntraced(function* (folder: string, files: Files, plan: ImportPlan, report: ImportReport) {
  const words = yield* format;
  const { join } = yield* Path.Path;
  const says = ({ column, fault }: ImportProblem) =>
    `${column === null ? "" : `${column}: `}${faultText(fault, words)}`;
  const lineOf = ({ id, kind, line, outcome, problems, remarks }: ImportEntry) => [
    kind,
    id,
    line === null ? "" : `${line}`,
    outcome,
    Array.join([...Array.map(problems, says), ...Array.map(remarks, (remark) => remarkText(remark, words))], " "),
  ];
  const all = yield* Csv.plain([["kind", "id", "line", "outcome", "what"], ...Array.map(report.entries, lineOf)]);
  yield* writeFolder(folder, { "report.csv": all });
  const refused = yield* refusedIn(files, plan, report, says);
  if (Record.isEmptyReadonlyRecord(refused)) return;
  // The columns go by their names here now, whatever they were called before.
  const kept = yield* Effect.orDie(Schema.encodeEffect(ImportPlan)({ ...plan, columns: {} }));
  yield* writeInto(join(folder, "refused"), kept, refused);
});

const folder = Argument.Directory("folder", { mustExist: true }).pipe(
  Argument.withDescription("The folder with the CSV files and the plan, import.json"),
);

const reportInto = Flag.String("report").pipe(
  Flag.withDescription("Write what became of every record into this new folder, and what was refused to go on from"),
  Flag.optional,
);

const perform = Effect.fnUntraced(function* (
  asked: { readonly folder: string; readonly json: boolean; readonly report: Option.Option<string> },
  mode: ImportMode,
) {
  if (!(yield* Installations.isSetUp)) {
    return yield* new Ended({ code: codes.configuration, says: "wsctl is not set up yet. `wsctl install` does it." });
  }
  const plan = yield* readPlan(asked.folder);
  const files = yield* readFiles(asked.folder);
  const report = yield* explained(Imports.perform(files, plan, mode));
  if (Option.isSome(asked.report)) yield* writeReport(asked.report.value, files, plan, report);
  yield* asked.json ? answer(ImportReport, report) : Effect.flatMap(reportText(report), (text) => Console.log(text));
  const isClean =
    Array.isReadonlyArrayEmpty(report.faults) && Array.every(report.counts, ({ refused }) => refused === 0);
  return yield* isClean ? Effect.void : Effect.fail(new Ended({ code: codes.attention }));
});

/** Those that need the installation. */
export const tried = Command.make("try", { folder, report: reportInto, json }, (asked) =>
  perform(asked, { isTrial: true, isPartial: false }),
).pipe(
  Command.withDescription("Check the files as a whole and say what would come of each record, and change nothing"),
);

export const run = Command.make(
  "run",
  {
    folder,
    isPartial: Flag.Boolean("leave-out").pipe(
      Flag.withDescription("Leave out what is refused, with all that belongs to it, instead of taking nothing over"),
      Flag.withDefault(false),
    ),
    report: reportInto,
    json,
  },
  ({ isPartial, ...asked }) => perform(asked, { isTrial: false, isPartial }),
).pipe(Command.withDescription("Take everything over at once, or nothing if something is refused"));

export const sample = Command.make(
  "sample",
  { folder: Argument.String("folder").pipe(Argument.withDescription("A new folder for the files")) },
  ({ folder: into }) =>
    Effect.gen(function* () {
      yield* writeInto(into, Sample.plan, yield* Sample.files);
      yield* Console.log(`${into} has a file for each kind of record, and the plan ${planName}.`);
    }),
).pipe(Command.withDescription("Write files to go on from, with every column that they can have"));

const variables = {
  identifier: "WSCTL_IMPORT_IDENTIFIER",
  secret: "WSCTL_IMPORT_SECRET",
  accessKey: "WSCTL_IMPORT_ACCESS_KEY",
};

/** What gets in there is never an option, which everyone on the machine could read in the list of programs. */
const credentials = Effect.gen(function* () {
  const identifier = yield* Config.option(Config.String(variables.identifier));
  const secret = yield* Config.option(Config.Redacted(variables.secret));
  const accessKey = yield* Config.option(Config.Redacted(variables.accessKey));
  if (Option.isSome(identifier) && Option.isSome(secret)) {
    return { identifier: identifier.value, secret: secret.value, accessKey };
  }
  return yield* new Ended({
    code: codes.configuration,
    says: `Set ${variables.identifier} and ${variables.secret} to API credentials that were made there, and ${variables.accessKey} if it asks for an access key.`,
  });
});

/** The secret goes with every question, so nothing between may read along. */
const SafeAddress = Schema.URLFromString.check(
  Schema.makeFilter(({ hash, password, protocol, search, username }) =>
    protocol === "https:" && `${username}${password}${search}${hash}` === ""
      ? undefined
      : "an address that begins with https://",
  ),
);

const toldText: Readonly<Record<Whmcs.Told, string>> = {
  drafts: "drafts of invoices, left there",
  attachments: "files of tickets, left there",
  fields: "values of custom fields, left there",
  options: "configurable options of services, left there",
  extras: "extras of domains, such as the protection of their owner, left there",
  people: "people who sign in beside the owner of an account, left there",
  passwords: "accounts of which no password came, whose owners have to choose a new one",
  marked: "texts that were written as HTML, now plain ones",
};

export const whmcs = Command.make(
  "whmcs",
  {
    folder: Argument.String("folder").pipe(Argument.withDescription("A new folder for the files")),
    address: Flag.String("address").pipe(
      Flag.withDescription("Where it is, such as https://billing.example.com"),
      Flag.withSchema(SafeAddress),
    ),
  },
  ({ address, folder: into }) =>
    Effect.gen(function* () {
      const access = { address, ...(yield* credentials) };
      yield* Console.log(
        "Reading all of it takes a while, as each account, invoice and ticket is a question of its own.",
      );
      const { files, plan, told } = yield* Whmcs.read(access).pipe(
        Effect.catchTag("ModuleError", (error) =>
          Effect.fail(new Ended({ code: isRefusal(error) ? codes.refused : codes.unavailable, says: error.detail })),
        ),
      );
      yield* writeInto(into, plan, files);
      const words = yield* format;
      const counted = some(
        Array.map(Record.toEntries(told), ([what, count]) => [count, toldText[what]] as const),
        words,
        "\n",
      );
      yield* Console.log(
        Array.join(
          [
            ...(counted === "" ? [] : [counted]),
            `${into} has what was read. See what would come of it with \`wsctl import try ${into}\`.`,
          ],
          "\n",
        ),
      );
    }),
).pipe(
  Command.withDescription("Read everything from a WHMCS through its API into such files, and change nothing there"),
);
