/** The records of a domain as a zone file, as RFC 1035 describes it: most name servers and registrars write and read one. */
import { Array, Match, Number, Option, pipe, Result, Schema, String } from "effect";

import type { HostName } from "./Text.ts";
import { ZoneRecord } from "./Zone.ts";

/** A text is written in parts of no more than 255 bytes. */
const partBytes = 255;

const quoted = (text: string): string => {
  const encoder = new TextEncoder();
  const parts = Array.reduce(Array.fromIterable(text), Array.of(""), (all, character) => {
    const last = Array.lastNonEmpty(all);
    return encoder.encode(`${last}${character}`).length > partBytes
      ? Array.append(all, character)
      : Array.setLastNonEmpty(all, `${last}${character}`);
  });
  return Array.join(
    Array.map(parts, (part) => `"${String.replaceAll(/["\\]/g, "\\$&")(part)}"`),
    " ",
  );
};

/** Whatever a line holds, it stays one, so that nothing in it is taken for a record. */
const commented = (line: string) => `; ${String.replaceAll(/\s+/gu, " ")(line)}`;

const lineOf = (record: ZoneRecord): string => {
  const { host, ttl } = record;
  const line = (data: string) => Array.join([host, `${ttl}`, "IN", record._tag, data], "\t");
  return ZoneRecord.match(record, {
    A: ({ address }) => line(address),
    AAAA: ({ address }) => line(address),
    CNAME: ({ target }) => line(`${target}.`),
    MX: ({ priority, target }) => line(`${priority} ${target}.`),
    TXT: ({ text }) => line(quoted(text)),
    SRV: ({ port, priority, target, weight }) => line(`${priority} ${weight} ${port} ${target}.`),
    // Only the registrar knows these. No name server could answer with them.
    Redirect: ({ url }) => commented(`${host} -> ${url.href}`),
    Frame: ({ url }) => commented(`${host} -> ${url.href}`),
  });
};

/** Writes them. The records of other kinds are lines already, and only told of. */
export const write = (domain: HostName, records: ReadonlyArray<ZoneRecord>, others: ReadonlyArray<string>): string =>
  Array.join([`$ORIGIN ${domain}.`, ...Array.map(records, lineOf), ...Array.map(others, commented), ""], "\n");

/** What was read, and the lines that say nothing which wsctl could keep for the domain. */
export interface Reading {
  readonly records: ReadonlyArray<ZoneRecord>;
  readonly skipped: ReadonlyArray<string>;
}

interface Entry {
  readonly words: ReadonlyArray<string>;
  /** One that begins with a space is about the name of the one before. */
  readonly isIndented: boolean;
}

const nothing: Entry = { words: [], isIndented: false };

const unquoted = (word: string): string => String.replaceAll(/\\(.)/gsu, "$1")(String.slice(1, -1)(word));

/** The entries of a file, each of which is one line, or several within brackets. Comments are left out. */
const entriesOf = (text: string): ReadonlyArray<Entry> => {
  const pieces = Array.fromIterable(
    String.matchAll(/"(?:[^"\\]|\\.)*"|;[^\n]*|\n|[()]|[^\S\n]+|[^\s();"]+|"/gsu)(text),
  );
  const read = Array.reduce(
    pieces,
    { done: Array.empty<Entry>(), entry: nothing, depth: 0, isFresh: true },
    (state, [piece]) => {
      const { depth, done, entry, isFresh } = state;
      if (piece === "\n" && depth === 0) {
        return { done: Array.append(done, entry), entry: nothing, depth, isFresh: true };
      }
      if (piece === "(") return { ...state, depth: depth + 1, isFresh: false };
      if (piece === ")") return { ...state, depth: Number.max(depth - 1, 0), isFresh: false };
      if (String.isEmpty(String.trim(piece))) {
        return isFresh ? { ...state, entry: { ...entry, isIndented: true }, isFresh: false } : state;
      }
      return String.startsWith(";")(piece)
        ? state
        : { ...state, entry: { ...entry, words: Array.append(entry.words, piece) }, isFresh: false };
    },
  );
  return Array.filter(Array.append(read.done, read.entry), ({ words }) => words.length > 0);
};

const units: Readonly<Record<string, number>> = { s: 1, m: 60, h: 3600, d: 86_400, w: 604_800 };

/** For how long something is remembered: seconds, or numbers with units such as `1h30m`. */
const secondsOf = (word: string): Option.Option<number> =>
  // Only a unit separates two numbers, so that there is one way to read a word, however long it is.
  /^\d+([smhdw]\d+)*[smhdw]?$/i.test(word)
    ? Option.some(
        pipe(
          Array.fromIterable(String.matchAll(/(\d+)([smhdw]?)/gi)(word)),
          Array.map(([, count = "0", unit = ""]) =>
            Number.multiply(globalThis.Number(count), units[String.toLowerCase(unit)] ?? 1),
          ),
          Number.sumAll,
        ),
      )
    : Option.none();

const isClass = (word: string) => /^(in|ch|hs)$/i.test(word);

/** What stands before the kind of a record beside its name: how long it is remembered, and the class that all share. */
const headOf = (words: ReadonlyArray<string>, ttl: number): readonly [ttl: number, rest: ReadonlyArray<string>] =>
  Array.matchLeft(words, {
    onEmpty: () => [ttl, []],
    onNonEmpty: (word, rest) =>
      isClass(word)
        ? headOf(rest, ttl)
        : Option.match(secondsOf(word), { onNone: () => [ttl, words], onSome: (seconds) => headOf(rest, seconds) }),
  });

/** What wsctl gives a record that says nothing else, as every registrar takes it. */
export const usualTtl = 14_400;

const decoded = Schema.decodeUnknownOption(ZoneRecord);

/** A name of the file as a whole one. */
const absolute = (name: string, origin: string) =>
  name === "@" ? origin : String.endsWith(".")(name) ? String.slice(0, -1)(name) : `${name}.${origin}`;

/** What an entry says, if it is something that wsctl could keep. Its data stand behind the kind. */
const recordOf = (host: string | null, ttl: number, [kind = "", ...data]: ReadonlyArray<string>, origin: string) => {
  if (host === null) return Option.none();
  const [first = "", second = "", third = "", fourth = ""] = data;
  const all = { host, ttl: Number.clamp(ttl, { minimum: 60, maximum: 604_800 }) };
  return Match.value(String.toUpperCase(kind)).pipe(
    Match.whenOr("A", "AAAA", (_tag) => decoded({ ...all, _tag, address: first })),
    Match.when("CNAME", (_tag) => decoded({ ...all, _tag, target: absolute(first, origin) })),
    Match.when("MX", (_tag) =>
      decoded({ ...all, _tag, priority: globalThis.Number(first), target: absolute(second, origin) }),
    ),
    Match.when("TXT", (_tag) =>
      decoded({
        ...all,
        _tag,
        text: Array.join(
          Array.map(data, (word) => (String.startsWith('"')(word) ? unquoted(word) : word)),
          "",
        ),
      }),
    ),
    Match.when("SRV", (_tag) =>
      decoded({
        ...all,
        _tag,
        priority: globalThis.Number(first),
        weight: globalThis.Number(second),
        port: globalThis.Number(third),
        target: absolute(fourth, origin),
      }),
    ),
    Match.orElse(() => Option.none()),
  );
};

/** Reads what a zone file says of a domain. Names that are not below it, and kinds that wsctl does not know, are skipped. */
export const read = (domain: HostName, text: string): Reading => {
  const hostOf = (name: string) =>
    name === domain ? "@" : String.endsWith(`.${domain}`)(name) ? String.slice(0, -domain.length - 1)(name) : null;

  const [, found] = Array.mapAccum(
    entriesOf(text),
    { origin: String.String(domain), ttl: usualTtl, name: String.String(domain) },
    (state, { isIndented, words }) => {
      const [first = "", second = ""] = words;
      if (String.startsWith("$")(first)) {
        const directive = String.toUpperCase(first);
        const next =
          directive === "$ORIGIN"
            ? { ...state, origin: String.toLowerCase(absolute(second, state.origin)) }
            : directive === "$TTL"
              ? { ...state, ttl: Option.getOrElse(secondsOf(second), () => state.ttl) }
              : state;
        return [next, null];
      }
      const name = isIndented ? state.name : String.toLowerCase(absolute(first, state.origin));
      const [ttl, rest] = headOf(isIndented ? words : Array.drop(words, 1), state.ttl);
      return [
        { ...state, name },
        Option.match(recordOf(hostOf(name), ttl, rest, state.origin), {
          onNone: () => Result.fail(Array.join(words, " ")),
          onSome: Result.succeed,
        }),
      ];
    },
  );
  const [records, skipped] = Array.partition(
    Array.filter(found, (entry) => entry !== null),
    (entry) => entry,
  );
  return { records: Array.dedupe(records), skipped };
};
