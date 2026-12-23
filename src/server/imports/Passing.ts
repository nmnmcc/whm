/**
 * How the records of one kind are passed: which of them are here already, which can come, and what is wrong with the
 * others. Every record gets an answer, and what depends on a record gets one that says so.
 */
import { Array, DateTime, Effect, Function, HashSet, Option, Order, pipe, Record, Result, String } from "effect";
import { Digest, SecureRandom } from "effect/crypto";

import type { CalendarDate } from "#domain/CalendarDate";
import { midnight } from "#domain/CalendarDate";
import {
  columnsOf,
  type ImportEntry,
  type ImportFault,
  type ImportFile,
  type ImportKind,
  type ImportProblem,
  type ImportRemark,
  type RowOf,
} from "#domain/Imports";

import { type Ground, type Origin, originName } from "./Ground.ts";
import { problemIn, type Row } from "./Reading.ts";

export type Judged<A> = Result.Result<A, ReadonlyArray<ImportProblem>>;

/** Something that comes, with what somebody should know of it. */
export interface Fit<A> {
  readonly value: A;
  readonly remarks: ReadonlyArray<ImportRemark>;
}

type Parts = Readonly<Record<string, Judged<unknown>>>;

/** All parts of something, or all that is wrong with any of them. */
export function all<const P extends Parts>(
  parts: P,
): Judged<{ readonly [Name in keyof P]: Result.Result.Success<P[Name]> }>;
export function all(parts: Parts): Judged<unknown> {
  const problems = Array.flatMap(Record.values(parts), (part) => (Result.isFailure(part) ? part.failure : []));
  return Array.isReadonlyArrayEmpty(problems) ? Result.all(parts) : Result.fail(problems);
}

/** Nothing, or what is wrong. */
export const unless = (isWrong: boolean, problem: () => ImportProblem): Judged<void> =>
  isWrong ? Result.fail([problem()]) : Result.void;

/** A line that is judged, which says of each thing that is wrong in which column it is. */
export const judging = (file: ImportFile, line: number) => {
  const problem = (column: string | null, fault: ImportFault) => problemIn(file, line, column, fault);
  return {
    problem,
    /** What a column means, which has to be something. */
    must: <A>(column: string, found: Result.Result<A, ImportFault>): Judged<A> =>
      Result.mapError(found, (fault) => [problem(column, fault)]),
    /** What a column means if anything stands in it. */
    may: <A>(
      column: string,
      text: string | undefined,
      find: (text: string) => Result.Result<A, ImportFault>,
    ): Judged<A | null> =>
      text === undefined ? Result.succeed(null) : Result.mapError(find(text), (fault) => [problem(column, fault)]),
    /** What the line must say, though not every line of the file does. */
    given: <A>(column: string, value: A | null | undefined): Judged<A> =>
      Result.fromNullishOr(value, () => [problem(column, { _tag: "Field", problem: { _tag: "Missing" } })]),
  };
};

/** What a column means, if it can be anything here, and otherwise that it was left out. */
export const wherePossible = <A>(
  column: string,
  text: string | undefined,
  find: (text: string) => Option.Option<A>,
): Fit<A | null> => {
  const found = text === undefined ? Option.none() : find(text);
  return {
    value: Option.getOrNull(found),
    remarks: text !== undefined && Option.isNone(found) ? [{ _tag: "LeftOut", column }] : [],
  };
};

/** The middle of a day, which is on that day wherever the operator is. */
export const noonOf = (day: CalendarDate): DateTime.Utc => DateTime.add(midnight(day), { hours: 12 });

/** Which lines have a name first that must be there only once. */
export const repeats = <A>(rows: ReadonlyArray<A>, nameOf: (row: A) => string | null) => {
  const names = Array.filterMap(rows, (row) =>
    Result.map(Result.fromNullishOr(nameOf(row), Function.constVoid), (name) => [name, row] as const),
  );
  const firsts = new Map(Array.reverse(names));
  return (row: A): boolean => {
    const name = nameOf(row);
    return name !== null && firsts.get(name) !== row;
  };
};

/** A line as it goes into the check: with what it was before, if it came before, and what it will be called here. */
export interface Candidate<File extends ImportKind> {
  readonly row: Row<File>;
  /** Its ID in the other system. */
  readonly id: string;
  readonly recordId: string;
  readonly digest: string;
  /** Nothing if it is new. Of several with the same ID, the first one is meant. */
  readonly outcome: "changed" | "known" | "repeated" | null;
}

/** What tells that a record is still the same. Passwords are left out, as anybody could try which of them it is. */
const written = (file: ImportFile, cells: Readonly<Record<string, string>>): string =>
  Array.join(
    Array.map(
      Array.filter(columnsOf(file), (column) => column !== "password" && column !== "passwordHash"),
      (column) => cells[column] ?? "",
    ),
    // No file has it.
    "\0",
  );

/**
 * Names the records of a kind. Lists show what is newest by its ID, so the oldest record gets the first one. What
 * belongs to a record and has no ID is a part of what tells that it is the same.
 */
export const candidates = Effect.fnUntraced(function* <File extends ImportKind>(
  ground: Ground,
  file: File,
  rows: ReadonlyArray<Row<File>>,
  since: (record: RowOf<File>) => string,
  parts: (id: string) => ReadonlyArray<Row<"lines">> = () => [],
) {
  const random = yield* SecureRandom.SecureRandom;
  const digest = yield* Digest.Digest;
  const idOf = ({ cells }: Row<File>) => String.trim(cells["id"] ?? "");
  const isRepeated = repeats(rows, idOf);
  const inOrder = Array.sort(
    rows,
    Order.mapInput(Order.String, ({ read }: Row<File>) =>
      Result.match(read, { onFailure: () => "", onSuccess: since }),
    ),
  );
  return yield* Effect.forEach(
    inOrder,
    Effect.fnUntraced(function* (row) {
      const id = idOf(row);
      const said = [written(file, row.cells), ...Array.map(parts(id), ({ cells }) => written("lines", cells))];
      const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(Array.join(said, "\n")));
      const origin = ground.before.get(originName(file, id));
      return {
        row,
        id,
        recordId: origin?.recordId ?? (yield* random.uuidV7()),
        digest: hash,
        outcome: isRepeated(row)
          ? "repeated"
          : origin === undefined
            ? null
            : origin.digest === hash
              ? "known"
              : "changed",
      } satisfies Candidate<File>;
    }),
  );
});

/** A record that comes. */
export interface Coming<A> {
  readonly id: string;
  readonly digest: string;
  readonly value: A;
}

export interface Passed<A> {
  readonly entries: ReadonlyArray<ImportEntry>;
  readonly coming: ReadonlyArray<Coming<A>>;
  /** What comes, by the ID that it has there. */
  readonly found: ReadonlyMap<string, A>;
  readonly refused: HashSet.HashSet<string>;
  /** The records here, by their IDs here: those that come and those that came before. */
  readonly records: ReadonlyArray<string>;
}

/** Judges the records of a kind that have not come before. */
export const pass = <File extends ImportKind, A>(
  file: File,
  given: ReadonlyArray<Candidate<File>>,
  judge: (record: RowOf<File>, candidate: Candidate<File>) => Judged<Fit<A>>,
): Passed<A> => {
  const inFile = Array.sort(
    given,
    Order.mapInput(Order.Number, ({ row }: Candidate<File>) => row.line),
  );
  const judged = Array.map(inFile, (candidate) => {
    const { id, outcome, row } = candidate;
    const about = { kind: file, id, line: row.line };
    const answer = (entry: Pick<ImportEntry, "outcome" | "problems" | "remarks">, value: Option.Option<A>) => ({
      candidate,
      entry: { ...about, ...entry } satisfies ImportEntry,
      value,
    });
    if (outcome === "repeated") {
      const problems = [problemIn(file, row.line, "id", { _tag: "Twice", value: id })];
      return answer({ outcome: "refused", problems, remarks: [] }, Option.none());
    }
    if (outcome !== null) return answer({ outcome, problems: [], remarks: [] }, Option.none());
    return Result.match(
      Result.flatMap(row.read, (record) => judge(record, candidate)),
      {
        onFailure: (problems) => answer({ outcome: "refused", problems, remarks: [] }, Option.none()),
        onSuccess: ({ remarks, value }) => answer({ outcome: "added", problems: [], remarks }, Option.some(value)),
      },
    );
  });
  const coming = Array.filterMap(judged, ({ candidate: { digest, id }, value }) =>
    Result.fromOption(
      Option.map(value, (own) => ({ id, digest, value: own })),
      Function.constVoid,
    ),
  );
  return {
    entries: Array.map(judged, ({ entry }) => entry),
    coming,
    found: new Map(Array.map(coming, ({ id, value }) => [id, value] as const)),
    records: Array.filterMap(judged, ({ candidate: { recordId }, entry: { outcome } }) =>
      outcome === "refused" ? Result.failVoid : Result.succeed(recordId),
    ),
    refused: pipe(
      judged,
      Array.filter(({ entry }) => entry.outcome === "refused"),
      Array.map(({ entry }) => entry.id),
      HashSet.fromIterable,
    ),
  };
};

/**
 * Finds the records of a kind that others name: among those that come, and among those that are here since an import
 * before. An account that was erased here is not brought back by what belongs to it.
 */
export const finder =
  <A, B>(
    ground: Ground,
    kind: ImportKind,
    { found, refused }: Pick<Passed<A>, "found" | "refused">,
    ofComing: (value: A) => B,
    ofHere: (origin: Origin) => B | undefined,
  ) =>
  (id: string): Result.Result<B, ImportFault> => {
    const coming = found.get(id);
    if (coming !== undefined) return Result.succeed(ofComing(coming));
    const origin = ground.before.get(originName(kind, id));
    if (origin !== undefined) return Result.fromNullishOr(ofHere(origin), () => ({ _tag: "Gone", id }));
    return Result.fail(HashSet.has(refused, id) ? { _tag: "Dependent", kind, id } : { _tag: "NoRecord", kind, id });
  };

/** What is judged in two steps, as one. */
export const both = <A>(first: Passed<A>, second: Passed<A>): Passed<A> => ({
  entries: [...first.entries, ...second.entries],
  coming: [...first.coming, ...second.coming],
  found: new Map([...first.found, ...second.found]),
  refused: HashSet.union(first.refused, second.refused),
  records: [...first.records, ...second.records],
});
