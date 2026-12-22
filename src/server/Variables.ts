/**
 * Every variable of the environment that wsctl reads. They are all in one
 * place, so that whoever sets wsctl up is told at once of everything that is
 * missing or cannot be used, and what belongs there instead.
 */
import { Array, Config, Effect, Option, Schema, SchemaTransformation, String } from "effect";

import { Encryption } from "#domain/MailAccounts";
import { Email } from "#domain/Text";

import packageJson from "../../package.json" with { type: "json" };

export interface Variable<out A> {
  readonly name: string;
  readonly config: Config.Config<A>;
  /** Whether wsctl cannot do without it. */
  readonly isRequired: Config.Config<boolean>;
  /** What belongs there, as the end of a sentence. */
  readonly needs: string;
}

const always = Config.succeed(true);
const never = Config.succeed(false);

const variable = <A>(
  name: string,
  needs: string,
  config: (name: string) => Config.Config<A>,
  isRequired = never,
): Variable<A> => ({ name, needs, isRequired, config: config(name) });

/** The address has a password, so that no error may repeat it. */
const DatabaseAddress = Schema.Redacted(
  Schema.String.check(
    Schema.makeFilter((text) => Array.contains(["postgres:", "postgresql:"], URL.parse(text)?.protocol)),
  ),
);

export const databaseUrl = variable(
  "WSCTL_DATABASE_URL",
  "the address of the database, such as postgres://wsctl:secret@db.example.com/wsctl",
  (name) => Config.schema(DatabaseAddress, name),
  always,
);

const Several = Schema.Int.check(Schema.isGreaterThan(0));

export const databaseConnections = variable(
  "WSCTL_DATABASE_CONNECTIONS",
  "a number of connections, such as 20",
  (name) => Config.schema(Several, name).pipe(Config.withDefault(20)),
);

const Key = Schema.Uint8ArrayFromBase64.check(Schema.makeFilter(({ length }) => length === 32));

/** The first one seals and all of them open, so that keys can be replaced. */
export const secretKeys = variable(
  "WSCTL_SECRET_KEY",
  "a key of 32 bytes in Base64, such as `wsctl keygen` makes, or several of them with commas and no spaces between",
  (name) => Config.Array(Key, name),
  always,
);

const ownMachine = ["localhost", "127.0.0.1", "[::1]"];

/** Passwords and cookies cross the network, so nobody may read along. */
const Address = Schema.URLFromString.pipe(
  Schema.check(
    Schema.makeFilter(
      ({ hostname, protocol }) =>
        protocol === "https:" || (protocol === "http:" && Array.contains(ownMachine, hostname)) || "an https address",
    ),
    Schema.makeFilter(
      ({ hash, pathname, search }) =>
        (/^(?:\/[\w.~-]+)*\/?$/.test(pathname) && search === "" && hash === "") ||
        "an address that ends with its path, which has only letters, digits, and the signs . _ ~ -",
    ),
  ),
  // The path is a directory, in which everything else has its name.
  Schema.decode(
    SchemaTransformation.transform<URL, URL>({
      decode: (url) => new URL(`${String.replace(/\/$/, "")(url.href)}/`),
      encode: (url) => url,
    }),
  ),
);

export const url = variable(
  "WSCTL_URL",
  "the public address with https and at most a path of letters, digits and . _ ~ -, such as https://my.example.com",
  (name) => Config.schema(Address, name),
  always,
);

/** Where the source of an unchanged wsctl is. */
export const ownSource = new URL(String.replace(/^git\+(.*)\.git$/, "$1")(packageJson.repository.url));

export const sourceUrl = variable("WSCTL_SOURCE_URL", "the address where the source of this wsctl is", (name) =>
  Config.URL(name).pipe(Config.withDefault(ownSource)),
);

export const dataDirectory = variable(
  "WSCTL_DATA_DIR",
  "the directory for attachments and other files, such as /var/lib/wsctl",
  Config.NonEmptyString,
  always,
);

export const host = variable("WSCTL_HOST", "the address to listen on, such as 127.0.0.1", (name) =>
  Config.String(name).pipe(Config.withDefault("127.0.0.1")),
);

export const port = variable("WSCTL_PORT", "the port to listen on, such as 8080", (name) =>
  Config.Port(name).pipe(Config.withDefault(8080)),
);

const networks = (name: string) => Config.Array(Schema.IpNetworkFromString, name).pipe(Config.withDefault([]));

/** Only the web servers in these networks are believed when they say for whom they ask. */
export const trustedProxies = variable(
  "WSCTL_TRUSTED_PROXIES",
  "the networks of the web servers in front, each with its length, such as 127.0.0.1/32,10.0.0.0/8",
  networks,
);

export const reachableNetworks = variable(
  "WSCTL_REACHABLE_NETWORKS",
  "the networks of your own that notifications and plugins may go to, each with its length, such as 10.0.5.17/32",
  networks,
);

export const smtpHost = variable("WSCTL_SMTP_HOST", "the name of the mail server", (name) =>
  Config.option(Config.NonEmptyString(name)),
);

/** Without it, the usual port for the encryption. */
export const smtpPort = variable("WSCTL_SMTP_PORT", "the port of the mail server, such as 587", (name) =>
  Config.option(Config.Port(name)),
);

export const smtpEncryption = variable("WSCTL_SMTP_TLS", "one of starttls, implicit and none", (name) =>
  Config.Literals(Encryption.literals, name).pipe(Config.withDefault("starttls")),
);

export const smtpUser = variable("WSCTL_SMTP_USER", "the user at the mail server", (name) =>
  Config.option(Config.NonEmptyString(name)),
);

export const smtpPassword = variable("WSCTL_SMTP_PASSWORD", "the password at the mail server", (name) =>
  Config.option(Config.Redacted(name)),
);

export const mailFrom = variable(
  "WSCTL_MAIL_FROM",
  "the address that mails come from, such as billing@example.com",
  (name) => Config.schema(Email, name),
  Config.map(smtpHost.config, Option.isSome),
);

export const fonts = variable(
  "WSCTL_FONTS",
  "the directory with the fonts Noto Sans and Noto Sans CJK, such as /usr/share/fonts",
  (name) => Config.String(name).pipe(Config.withDefault("/usr/share/fonts")),
);

/** A package of npm, maybe with a version, a range or a tag behind its name, or the absolute path of a directory. */
const PluginPlace = Schema.Trim.check(
  Schema.isPattern(/^(?:\/.+|(?:@[a-z0-9~_][\w.~-]*\/)?[a-z0-9~_][\w.~-]*(?:@[^\s@][^@]*)?)$/iu),
);

export const plugins = variable(
  "WSCTL_PLUGINS",
  "packages of npm or absolute paths of directories, separated by commas, such as @acme/wsctl-pay@1.4.0,/srv/our-bank",
  (name) => Config.Array(PluginPlace, name).pipe(Config.withDefault([])),
);

/** Where the scripts and styles come from while wsctl is developed. */
export const viteUrl = variable("WSCTL_VITE_URL", "the address of Vite, such as http://localhost:5173", (name) =>
  Config.option(Config.URL(name)),
);

/** All of them, in the order in which the guide of the configuration has them. */
export const all: ReadonlyArray<Variable<unknown>> = [
  databaseUrl,
  secretKeys,
  url,
  dataDirectory,
  host,
  port,
  trustedProxies,
  databaseConnections,
  smtpHost,
  smtpEncryption,
  smtpPort,
  smtpUser,
  smtpPassword,
  mailFrom,
  reachableNetworks,
  fonts,
  sourceUrl,
  plugins,
  viteUrl,
];

/** What is there already is never repeated, as it may be a secret. */
const problemWith = ({ config, isRequired, name, needs }: Variable<unknown>) =>
  Effect.gen(function* () {
    const found = yield* Config.option(config);
    return Option.isNone(found) && (yield* isRequired)
      ? Option.some(`${name} is not set. It needs ${needs}.`)
      : Option.none();
  }).pipe(
    Effect.catchTag("ConfigError", () => Effect.succeedSome(`${name} cannot be used as it is. It needs ${needs}.`)),
  );

/** What is missing or wrong, a sentence or two for each variable. */
export const problems = Effect.map(Effect.forEach(all, problemWith), Array.getSomes);
