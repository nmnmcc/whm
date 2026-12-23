/**
 * Users of HestiaCP, through its API with an access key. Each call runs one of
 * its commands with numbered arguments. The header `Hestia-Exit-Code` tells
 * how the command ended, and the body is what it wrote: data in JSON, or why
 * it failed.
 *
 * Each service is a user of its own, with its domain for web, DNS and mail.
 * HestiaCP keeps all limits in packages, so options choose the package and
 * nothing more.
 */
import { Array, Effect, Option, Predicate, Record, Redacted, Schema, String } from "effect";
import { HttpClientRequest } from "effect/http";

import type { Language } from "#domain/Language";

import { exchange, Http } from "../Http.ts";
import { type ModuleError, refused, unreachable } from "../ModuleError.ts";
import { type Account, define, type Listed, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { once } from "./Once.ts";
import { dayIn, emailIn, hostIn } from "./Reading.ts";

const usualPort = 8083;

const notFound = 3;

/**
 * Codes that say that it may work later: the server is too busy, a host, the
 * FTP or the database server does not answer, or a service did not restart.
 */
const later = [14, 15, 16, 17, 20];

const ExitCode = Schema.FiniteFromString.check(Schema.isInt());

/** HestiaCP writes every value as a text. */
const User = Schema.Struct({
  NAME: Schema.String,
  PACKAGE: Schema.String,
  CONTACT: Schema.String,
  ROLE: Schema.String,
  SUSPENDED: Schema.String,
  DATE: Schema.String,
});

const Megabytes = Schema.FiniteFromString;
const Limit = Schema.Union([Schema.Literal("unlimited"), Megabytes]);

/** A user, as HestiaCP shows one alone, with what it uses. */
const Shown = Schema.Struct({
  ...User.fields,
  U_DISK: Megabytes,
  DISK_QUOTA: Limit,
  U_BANDWIDTH: Megabytes,
  BANDWIDTH: Limit,
});

/** The web domains of a user, in the order in which they were added. A user without any has an empty list. */
const Domains = Schema.Union([Schema.Record(Schema.String, Schema.Struct({ IP: Schema.String })), Schema.Tuple([])]);

const languages: Readonly<Record<Language, string>> = {
  en: "en",
  de: "de",
  fr: "fr",
  ja: "ja",
  "pt-BR": "pt-br",
  "zh-Hans": "zh-cn",
  "zh-Hant": "zh-tw",
};

/** HestiaCP refuses quotes and angle brackets in a name, and writes it into its JSON as it is. */
const nameIn = String.replace(/['"<>\\\p{Cc}]/gu, "");

/** HestiaCP reads a password that begins with /tmp/ from that file. */
const passwordOf = ({ password }: Account): Effect.Effect<string, ModuleError> => {
  const text = Redacted.value(password);
  return String.startsWith("/tmp/")(text)
    ? refused("HestiaCP takes a password that begins with /tmp/ for the name of a file.")
    : Effect.succeed(text);
};

const limitOf = (limit: typeof Limit.Type): number | null => (limit === "unlimited" ? null : limit);

const nonsense = unreachable("The answer makes no sense.");

interface Outcome {
  readonly code: number;
  readonly text: string;
}

const ended = ({ code, text }: Outcome): Effect.Effect<string, ModuleError> => {
  if (code === 0) return Effect.succeed(text);
  const reason = `${text || "HestiaCP refused."} (code ${code})`;
  return Array.contains(later, code) ? unreachable(reason) : refused(reason);
};

const connect = (http: Http["Service"], server: Server) => {
  const { base, client } = endpoint(http, server, usualPort);

  /** Runs a command, and tells how it ended and what it wrote. */
  const send = Effect.fn("HestiaCP.send")(function* (command: string, ...values: ReadonlyArray<string>) {
    const answer = yield* exchange(
      client,
      HttpClientRequest.post(`${base}/api/`).pipe(
        HttpClientRequest.bodyUrlParams({
          access_key: server.username,
          secret_key: Redacted.value(server.secret),
          cmd: command,
          ...Record.fromEntries(Array.map(values, (value, index) => [`arg${index + 1}`, value] as const)),
        }),
      ),
    );
    // An empty text would be read as 0.
    const code = Option.fromNullishOr(answer.headers["hestia-exit-code"]).pipe(
      Option.filter(String.isNonEmpty),
      Option.flatMap(Schema.decodeOption(ExitCode)),
    );
    return Option.isSome(code)
      ? { code: code.value, text: String.trim(answer.text) }
      : yield* unreachable(`HestiaCP answered with status ${answer.status}.`);
  });

  const run = (command: string, ...values: ReadonlyArray<string>) => Effect.flatMap(send(command, ...values), ended);

  const read = <S extends Schema.Constraint>(schema: S, command: string, ...values: ReadonlyArray<string>) =>
    Effect.flatMap(run(command, ...values), (text) =>
      Effect.catch(Schema.decodeEffect(Schema.fromJsonString(schema))(text), () => nonsense),
    );

  /** HestiaCP shows a user under the user's name. */
  const user = (username: string) =>
    Effect.flatMap(read(Schema.Record(Schema.String, Shown), "v-list-user", username, "json"), (users) =>
      Option.match(Record.get(users, username), { onNone: () => nonsense, onSome: Effect.succeed }),
    );

  return { read, run, send, user };
};

const accountsOf = Effect.fn("HestiaCP.accounts")(function* (http: Http["Service"], server: Server) {
  const { read } = connect(http, server);
  const users = yield* read(Schema.Record(Schema.String, User), "v-list-users", "json");
  // Administrators and the servers of a DNS cluster are users as well.
  const customers = Array.filter(Record.toEntries(users), ([, { ROLE }]) => ROLE === "user");
  return yield* Effect.forEach(
    customers,
    ([username, { CONTACT, DATE, NAME, PACKAGE, SUSPENDED }]) =>
      Effect.map(read(Domains, "v-list-web-domains", username, "json"), (domains): Listed => {
        const first = Array.head(Predicate.isIterable(domains) ? [] : Record.toEntries(domains));
        return {
          id: username,
          username,
          domain: Option.match(first, { onNone: () => null, onSome: ([domain]) => hostIn(domain) }),
          name: NAME,
          company: "",
          email: emailIn(CONTACT),
          plan: PACKAGE,
          ip: Option.match(first, { onNone: () => "", onSome: ([, { IP }]) => IP }),
          suspended: SUSPENDED === "yes",
          since: dayIn(DATE),
          reseller: null,
          data: {},
        };
      }),
    { concurrency: 5 },
  );
});

export const hestiacp: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("hestiacp", {
    // Its databases and their users are named after it, with more behind.
    usernameLength: 16,
    test: (server) => Effect.asVoid(connect(http, server).run("v-list-sys-config", "json")),
    accounts: (server) => accountsOf(http, server),
    open: (server, settings) => {
      const { run, send, user } = connect(http, server);
      const packageOf = ({ options }: Account): string => options["package"] || settings.package;
      /** Whether a user is that of the service. One of the same name may be someone else's. */
      const isOf = ({ owner, username }: Account) =>
        Effect.map(user(username), ({ CONTACT }) => CONTACT === owner.email);
      const isSuspended = (username: string) => Effect.map(user(username), ({ SUSPENDED }) => SUSPENDED === "yes");
      return {
        create: Effect.fn("HestiaCP.create")(function* (account) {
          const { domain, owner, username } = account;
          const password = yield* passwordOf(account);
          const name = nameIn(owner.name);
          yield* once(
            run("v-add-user", username, password, owner.email, packageOf(account), ...(name === "" ? [] : [name])),
            isOf(account),
          );
          yield* run("v-change-user-language", username, languages[owner.language]);
          if (domain !== null) {
            // HestiaCP answers a domain that is there with the limit of the package, if that is reached first.
            yield* once(
              run("v-add-domain", username, domain, ...(settings.ip === "" ? [] : [settings.ip])),
              Effect.as(run("v-list-web-domain", username, domain, "json"), true),
            );
          }
          return { username, data: {} };
        }),
        earlier: Effect.fn("HestiaCP.earlier")(function* (account) {
          const { username } = account;
          const { code } = yield* send("v-list-user", username, "json");
          const isThere = code !== notFound && (yield* isOf(account));
          return isThere ? Option.some({ username, data: {} }) : Option.none();
        }),
        // HestiaCP keeps no reason.
        suspend: ({ username }) => once(run("v-suspend-user", username), isSuspended(username)),
        // Lifting a suspension that is none would lift those of the user's domains as well.
        unsuspend: Effect.fn("HestiaCP.unsuspend")(function* ({ username }) {
          if (yield* isSuspended(username)) yield* run("v-unsuspend-user", username);
        }),
        terminate: ({ username }) =>
          Effect.flatMap(send("v-delete-user", username), (outcome) =>
            outcome.code === notFound ? Effect.void : Effect.asVoid(ended(outcome)),
          ),
        change: (account) => Effect.asVoid(run("v-change-user-package", account.username, packageOf(account))),
        setPassword: Effect.fn("HestiaCP.setPassword")(function* (account) {
          yield* run("v-change-user-password", account.username, yield* passwordOf(account));
        }),
        usage: ({ username }) =>
          Effect.map(user(username), ({ BANDWIDTH, DISK_QUOTA, U_BANDWIDTH, U_DISK }) => ({
            diskMegabytes: U_DISK,
            diskLimit: limitOf(DISK_QUOTA),
            trafficMegabytes: U_BANDWIDTH,
            trafficLimit: limitOf(BANDWIDTH),
          })),
      };
    },
  }),
);
