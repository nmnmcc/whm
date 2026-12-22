/**
 * What wsctl does not run without. Its commands look at all of it before they begin, so that whoever runs them reads
 * what is missing and what to do about it, and not where in the program it was missed.
 */
import {
  Array,
  Data,
  Effect,
  FileSystem,
  Layer,
  Number,
  Option,
  Path,
  Redacted,
  Schedule,
  Schema,
  SemVer,
  SemVerRange,
  Stream,
  String,
  Struct,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { SqlClient, type SqlError } from "effect/sql";

import { areCurrent, type Check, type Migrations as Progress } from "#domain/Health";

import packageJson from "../../package.json" with { type: "json" };
import { extensions } from "./database/Database.ts";
import * as Postgres from "./database/Postgres.ts";
import * as Fonts from "./documents/Fonts.ts";
import * as Assets from "./http/Assets.ts";
import * as Migrations from "./Migrations.ts";
import * as Installed from "./plugins/Installed.ts";
import * as Loader from "./plugins/Loader.ts";
import * as Variables from "./Variables.ts";
import { newest } from "./VersionHistory.ts";

/** What can be missing. */
export const Lack = Schema.Literals([
  "NodeTooOld",
  "VariableUnfit",
  "DatabaseSilent",
  "PostgresTooOld",
  "ExtensionMissing",
  "ProgramsMissing",
  "MigrationsPending",
  "TablesNewer",
  "DirectoryClosed",
  "PluginUnloadable",
  "FontsMissing",
  "PagesMissing",
]);
export type Lack = typeof Lack.Type;

/** The first version of PostgreSQL that has `uuidv7`. */
const postgres = 18;
const node = String.replace(/^>=(\d+)\..*$/, "$1")(packageJson.engines.node);

/** What somebody gets for wsctl before they install it. The guide of the installation has the same list. */
export const needs = {
  NodeTooOld: `Node.js ${node} or later`,
  PostgresTooOld: `PostgreSQL ${postgres} or later`,
  ExtensionMissing: `The extensions ${Array.join(extensions, " and ")} of PostgreSQL`,
  ProgramsMissing: "The programs pg_dump, pg_restore and psql, as new as PostgreSQL",
  DirectoryClosed: "A directory for files",
  FontsMissing: "Noto Sans and Noto Sans CJK",
} satisfies { readonly [Name in Lack]?: string };

const met = (name: Lack, says: string): Check => ({ name, ok: true, says });
const unmet = (name: Lack, says: string): Check => ({ name, ok: false, says });

const ofNode = Effect.sync(() => {
  const { node: running } = process.versions;
  return SemVerRange.matches(SemVerRange.parseUnsafe(packageJson.engines.node), SemVer.parseUnsafe(running))
    ? met("NodeTooOld", `${needs.NodeTooOld} (${running})`)
    : unmet("NodeTooOld", `Node.js ${running} found, ${node} needed.`);
});

const ofVariables = Effect.map(
  Variables.problems,
  Array.match({
    onEmpty: () => [met("VariableUnfit", "The variables of the environment")],
    onNonEmpty: Array.map((problem) => unmet("VariableUnfit", problem)),
  }),
);

const About = Schema.Tuple([
  Schema.Struct({ version: Schema.String, major: Schema.Int, available: Schema.Array(Schema.String) }),
]);

/** What is to be said of a server of PostgreSQL. */
export const judged = ({ available, major, version }: (typeof About.Type)[0]): ReadonlyArray<Check> =>
  major < postgres
    ? [unmet("PostgresTooOld", `PostgreSQL ${major} found, ${postgres} needed.`)]
    : [
        met("PostgresTooOld", `${needs.PostgresTooOld} (${version})`),
        Array.match(Array.difference(extensions, available), {
          onEmpty: () => met("ExtensionMissing", needs.ExtensionMissing),
          onNonEmpty: (lacking) =>
            unmet(
              "ExtensionMissing",
              `PostgreSQL lacks ${Array.join(lacking, " and ")}. Some systems have its extensions in a package of its own, postgresql-contrib.`,
            ),
        }),
      ];

/** Where a database is, without the user and the password. */
const placeOf = (address: Redacted.Redacted) => {
  const { hostname, port, searchParams } = new URL(Redacted.value(address));
  const host = searchParams.get("host") ?? (hostname === "" ? "localhost" : hostname);
  const at = port === "" ? "5432" : port;
  return String.startsWith("/")(host) ? `${host}/.s.PGSQL.${at}` : `${host}:${at}`;
};

/** A name can lead to several addresses. Then there is an error for each of them, and none for all. */
const Refusal = Schema.Union([
  Schema.Struct({ errors: Schema.NonEmptyArray(Schema.Struct({ message: Schema.NonEmptyString })) }),
  Schema.Struct({ message: Schema.NonEmptyString }),
]);

const refusalOf = ({ reason }: SqlError.SqlError): string =>
  Option.match(Schema.decodeUnknownOption(Refusal)(reason.cause), {
    onNone: () => reason.message,
    onSome: (refusal) => ("errors" in refusal ? refusal.errors[0].message : refusal.message),
  });

const firstLine = (text: string): string => Array.headNonEmpty(String.split(text, "\n"));

/** Whether the tables are as this version of wsctl and its plugins know them. */
export const ofProgress = (progress: Progress): Check => {
  const { applied, pending, unknown } = progress;
  if (areCurrent(progress)) return met("MigrationsPending", "The tables are up to date");
  return Array.isReadonlyArrayNonEmpty(unknown)
    ? unmet(
        "TablesNewer",
        `The tables are those of a newer version, which applied ${Array.join(unknown, ", ")}. Start that one, or go back with \`wsctl rollback\`.`,
      )
    : unmet(
        "MigrationsPending",
        applied === 0
          ? "The database has no tables yet. Run `wsctl install`."
          : `The tables are not up to date. Run \`wsctl migrate\`, which applies ${Array.join(pending, ", ")}.`,
      );
};

/** Backups are made with these programs, and restored with them. They read no database that is newer than they are. */
const ofPrograms = Effect.fnUntraced(function* (server: number) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const lacking = yield* Effect.filter(["pg_dump", "pg_restore", "psql"], (program) =>
    spawner.string(ChildProcess.make(program, ["--version"])).pipe(
      Effect.map((said) =>
        Option.match(
          Option.flatMap(String.match(/ (\d+)[^ ]*\s*$/)(said), ([, major = ""]) => Number.parse(major)),
          { onNone: () => true, onSome: (major) => major < server },
        ),
      ),
      Effect.orElseSucceed(() => true),
    ),
  );
  return Array.isReadonlyArrayEmpty(lacking)
    ? met("ProgramsMissing", needs.ProgramsMissing)
    : unmet(
        "ProgramsMissing",
        `${Array.join(lacking, " and ")} of PostgreSQL ${server} cannot be found. Many systems have them in a package postgresql-client.`,
      );
});

const ofDatabase = Effect.gen(function* () {
  const place = placeOf(yield* Variables.databaseUrl.config);
  return yield* Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [about] = yield* sql`
      select split_part(current_setting('server_version'), ' ', 1) as version,
        current_setting('server_version_num')::int / 10000 as major,
        array(select name::text from pg_available_extensions) as available
    `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(About)), Effect.catchTag("SchemaError", Effect.die));
    const checks = [met("DatabaseSilent", `The database answers at ${place}`), ...judged(about)];
    return about.major < postgres
      ? checks
      : [...checks, yield* ofPrograms(about.major), ofProgress(yield* Migrations.progress)];
  }).pipe(
    (looks) => Effect.flatMap(Layer.build(Postgres.layerClient), (context) => Effect.provideContext(looks, context)),
    Effect.catchTag("SqlError", (error) =>
      Effect.succeed([
        unmet(
          "DatabaseSilent",
          `The database cannot be used at ${place} (${refusalOf(error)}). Start PostgreSQL there, or correct WSCTL_DATABASE_URL.`,
        ),
      ]),
    ),
  );
}).pipe(
  Effect.scoped,
  // Without its address there is no database to look at, and what is wrong with a variable is said there.
  Effect.catchTag("ConfigError", () => Effect.succeed([])),
);

/** Only looks: whoever asks may be somebody else than the user that wsctl runs as, and would own what they make. */
const ofDirectory = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.resolve(yield* Variables.dataDirectory.config);
  /** The part of a path that is there already. */
  const nearest = (to: string): Effect.Effect<string> =>
    Effect.flatMap(
      Effect.orElseSucceed(files.exists(to), () => false),
      (isThere) => (isThere || path.dirname(to) === to ? Effect.succeed(to) : nearest(path.dirname(to))),
    );
  const place = yield* nearest(path.join(directory, "attachments"));
  const isOpen = yield* Effect.gen(function* () {
    yield* files.access(place, { writable: true });
    return (yield* files.stat(place)).type === "Directory";
  }).pipe(Effect.orElseSucceed(() => false));
  return [
    isOpen
      ? met("DirectoryClosed", `${needs.DirectoryClosed} (${directory})`)
      : unmet(
          "DirectoryClosed",
          `wsctl cannot write into ${place}. Give it to the user that runs wsctl, or correct WSCTL_DATA_DIR.`,
        ),
  ];
}).pipe(Effect.catchTag("ConfigError", () => Effect.succeed([])));

/** What is to be said of plugins that were read. Those that came with wsctl are only named if something is wrong. */
export const ofFound = (
  found: ReadonlyArray<Pick<Loader.Found, "name" | "problems" | "source">>,
): ReadonlyArray<Check> =>
  Array.match(
    Array.filter(found, ({ problems }) => Array.isReadonlyArrayNonEmpty(problems)),
    {
      onEmpty: () => {
        const others = Array.filter(found, ({ source }) => source !== "bundled");
        const named = Array.join(Array.map(others, Struct.get("name")), " and ");
        return [met("PluginUnloadable", `The plugins${named === "" ? "" : `, ${named} among them`}`)];
      },
      onNonEmpty: Array.map(({ name, problems }) =>
        // The file and the line of what a plugin threw are for its makers, who find them with `wsctl plugins`.
        unmet(
          "PluginUnloadable",
          `The plugin ${name} cannot be loaded (${Array.join(Array.map(problems, firstLine), " ")}). Correct it, or take it out of WSCTL_PLUGINS.`,
        ),
      ),
    },
  );

const ofPlugins = Installed.all.pipe(
  Effect.map((candidates) => ofFound(Loader.found(candidates))),
  Effect.catchTag("ConfigError", () => Effect.succeed([])),
);

const ofFonts = Fonts.find.pipe(
  Effect.as(met("FontsMissing", needs.FontsMissing)),
  Effect.catchTag("FontsMissing", ({ message }) => Effect.succeed(unmet("FontsMissing", message))),
  Effect.map(Array.of),
  Effect.catchTag("ConfigError", () => Effect.succeed([])),
);

const ofPages = Assets.isBuilt.pipe(
  Effect.map((isBuilt) => [
    isBuilt
      ? met("PagesMissing", "The pages are built")
      : unmet("PagesMissing", "The scripts and styles of the pages are not built. Run `pnpm build`."),
  ]),
  Effect.catchTag("ConfigError", () => Effect.succeed([])),
);

/** Everything that was looked at. What cannot be looked at for a reason that is in the list is not in it. */
export const checks = Effect.map(
  Effect.all([Effect.map(ofNode, Array.of), ofVariables, ofDatabase, ofDirectory, ofPlugins, ofFonts, ofPages]),
  Array.flatten,
).pipe(Effect.withSpan("Requirements.checks"));

/** Something is missing, and whatever was to begin has not begun. */
export class Unready extends Data.TaggedError("Unready")<{
  readonly lacks: Array.NonEmptyReadonlyArray<Check>;
}> {}

/** What the commands can do without that come before the tables are up to date. The pages may be built after them. */
export const beforeMigration: ReadonlyArray<Lack> = ["MigrationsPending", "PagesMissing"];
/** What the commands can do without that take the tables as they are. */
export const withAnyTables: ReadonlyArray<Lack> = [...beforeMigration, "TablesNewer"];
/** What the commands can do without that serve no pages. */
export const withoutPages: ReadonlyArray<Lack> = ["PagesMissing"];

/** Fails if anything is missing but what one can do without. */
export const examine = (dispensable: ReadonlyArray<Lack>) =>
  Effect.flatMap(checks, (all) =>
    Array.match(
      Array.filter(all, ({ name, ok }) => !ok && !Array.some(dispensable, (lack) => lack === name)),
      { onEmpty: () => Effect.void, onNonEmpty: (lacks) => Effect.fail(new Unready({ lacks })) },
    ),
  );

/** What a command works with, once nothing is missing. */
export const after = <A, E, R>(dispensable: ReadonlyArray<Lack>, layer: Layer.Layer<A, E, R>) =>
  Layer.unwrap(Effect.as(examine(dispensable), layer));

/**
 * Fails as soon as an update has changed the tables, or was taken back. Whoever serves ends then, as it would read and
 * write what it does not know. The tables tell of the update themselves, as the files of the next version may lie where
 * this one was started from.
 */
export const overtaken = Effect.gen(function* () {
  const own = yield* newest;
  // One may have come since the tables were looked at.
  const tables = ofProgress(yield* Migrations.progress);
  if (!tables.ok) return yield* new Unready({ lacks: [tables] });
  yield* Postgres.announcements.pipe(
    Stream.mapEffect(() => newest),
    // What happens while the database is away is seen as soon as it is back.
    Stream.retry(Schedule.spaced("5 seconds")),
    Stream.takeWhile((id) => id === own),
    Stream.runDrain,
  );
  return yield* new Unready({
    lacks: [
      unmet("TablesNewer", "The tables were made ready for another version of wsctl or of a plugin. Start that one."),
    ],
  });
});
