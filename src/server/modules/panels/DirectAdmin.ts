/**
 * DirectAdmin accounts, through its older interface of commands. Those that
 * change something are posted, so that no password is part of an address.
 * Answers are written like the fields of a form. One whose `error` is not 0
 * is a refusal. Lists and settings have no `error`.
 */
import { Array, DateTime, Effect, Option, pipe, Predicate, Schema, String } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";

import { type Answer, exchange, Http, isSuccess } from "../Http.ts";
import { isRefusal, ModuleError, refused, unreachable } from "../ModuleError.ts";
import { type Account, define, type Listed, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { once } from "./Once.ts";
import { emailIn, hostIn } from "./Reading.ts";

const usualPort = 2222;

const Verdict = Schema.Struct({
  error: Schema.optionalKey(Schema.String),
  text: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(Schema.String),
});

const Done = Schema.Struct({ error: Schema.Literal("0") });

/** The accounts of the user that is signed in. There is no list if there are none. */
const Users = Schema.Struct({ list: Schema.optionalKey(Schema.Array(Schema.String)) });

const Config = Schema.Struct({ domain: Schema.String, email: Schema.String });

/** The same of an account that anyone may have made, at any time. */
const Listing = Schema.Struct({
  domain: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  ip: Schema.optionalKey(Schema.String),
  package: Schema.optionalKey(Schema.String),
  suspended: Schema.optionalKey(Schema.String),
  date_created: Schema.optionalKey(Schema.String),
  creator: Schema.optionalKey(Schema.String),
  usertype: Schema.Literals(["user", "reseller", "admin"]),
});

/** The name of the package of an account whose limits somebody has changed. */
const changed = "custom";

/** In megabytes, with a fraction. */
const Size = Schema.NonEmptyString.pipe(
  Schema.decodeTo(Schema.FiniteFromString.check(Schema.isGreaterThanOrEqualTo(0))),
);
const Limit = Schema.Union([Schema.Literal("unlimited"), Size]);

const Used = Schema.Struct({ quota: Size, bandwidth: Size });
const Limits = Schema.Struct({ quota: Limit, bandwidth: Limit });

const limitOf = (limit: typeof Limit.Type): number | null => (limit === "unlimited" ? null : Math.round(limit));

const fields =
  <S extends Schema.Constraint>(schema: S) =>
  ({ text }: Answer): Effect.Effect<S["Type"], ModuleError, S["DecodingServices"]> =>
    Schema.decodeEffect(Schema.fromURLSearchParams(schema))(new URLSearchParams(String.trim(text))).pipe(
      Effect.mapError(() => new ModuleError({ reason: "Unreachable", detail: "The answer makes no sense." })),
    );

/** Instead of an error, someone who may not come in gets the page to sign in, often with a status of success. */
const isTurnedAway = ({ headers, status, text }: Answer): boolean =>
  status === 401 ||
  status === 403 ||
  (isSuccess({ status }) && String.startsWith("<")(String.trimStart(text))) ||
  String.toLowerCase(headers["x-directadmin"] ?? "") === "unauthorized";

const connect = (http: Http["Service"], server: Server) => {
  const { base, client } = endpoint(http, server, usualPort);

  const send = Effect.fn("DirectAdmin.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer = yield* exchange(client, HttpClientRequest.basicAuth(request, server.username, server.secret));
    if (isTurnedAway(answer)) return yield* refused("DirectAdmin does not let this user in, or not do this.");
    if (!isSuccess(answer)) return yield* unreachable(`DirectAdmin answered with status ${answer.status}.`);
    const { details = "", error = "0", text = "" } = yield* fields(Verdict)(answer);
    if (error === "0") return answer;
    return yield* refused(
      pipe([text, details], Array.map(String.trim), Array.filter(String.isNonEmpty), Array.join(": ")) ||
        `Error ${error}.`,
    );
  });

  const run = (command: string, parameters: UrlParams.Input) =>
    send(HttpClientRequest.post(`${base}/${command}`).pipe(HttpClientRequest.bodyUrlParams(parameters))).pipe(
      Effect.flatMap(fields(Done)),
      Effect.asVoid,
    );

  const read = <S extends Schema.Constraint>(command: string, urlParams: UrlParams.Input, schema: S) =>
    Effect.flatMap(send(HttpClientRequest.get(`${base}/${command}`, { urlParams })), fields(schema));

  const users = (command: string) => Effect.map(read(command, {}, Users), ({ list = [] }) => list);

  return { run, read, users };
};

/** The day in a moment such as `Thu Oct 12 15:18:50 2023`. */
const madeOn = (text: string) =>
  Option.getOrNull(Option.map(DateTime.make(`${text} UTC`), (at) => CalendarDate.make(DateTime.formatIsoDateUtc(at))));

const accountsOf = Effect.fn("DirectAdmin.accounts")(function* (http: Http["Service"], server: Server) {
  const { read, users } = connect(http, server);
  // A reseller may not ask for all accounts, and has only their own.
  const names = yield* Effect.catchIf(users("CMD_API_SHOW_ALL_USERS"), isRefusal, () => users("CMD_API_SHOW_USERS"));
  const resellers = yield* Effect.catchIf(users("CMD_API_SHOW_RESELLERS"), isRefusal, () => Effect.succeed([]));
  const accounts = yield* Effect.forEach(
    names,
    (username) =>
      Effect.map(read("CMD_API_SHOW_USER_CONFIG", { user: username }, Listing), (config) => ({ ...config, username })),
    { concurrency: 5 },
  );
  return pipe(
    accounts,
    Array.filter(({ usertype }) => usertype !== "admin"),
    Array.map(({ username, ...config }): Listed => {
      const { creator = "", date_created: created, domain = "", email = "", ip = "", package: plan = "" } = config;
      return {
        id: username,
        username,
        domain: hostIn(domain),
        name: "",
        company: "",
        email: emailIn(email),
        plan: plan === changed ? "" : plan,
        ip,
        suspended: config.suspended === "yes",
        since: created === undefined ? null : madeOn(created),
        reseller: creator !== server.username && Array.contains(resellers, creator) ? creator : null,
        data: {},
      };
    }),
  );
});

export const directadmin: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("directadmin", {
    // The longest that DirectAdmin allows, unless its operator has raised it.
    usernameLength: 10,
    // Both administrators and resellers may ask for their accounts.
    test: (server) => Effect.asVoid(connect(http, server).users("CMD_API_SHOW_USERS")),
    accounts: (server) => accountsOf(http, server),
    open: (server, settings) => {
      const { read, run, users } = connect(http, server);
      const ip = settings.ip || server.ip;
      const packageOf = ({ options }: Account): string => options["package"] || settings.package;
      const setSuspended = ({ username }: Account, suspend: "Suspend" | "Unsuspend") =>
        run("CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", suspend, select0: username });
      return {
        create: Effect.fn("DirectAdmin.create")(function* (account) {
          const { domain, owner, password, username } = account;
          if (Predicate.isNull(domain)) return yield* refused("An account of DirectAdmin needs a domain.");
          if (ip === "") return yield* refused("Neither the product nor the server has an IP address.");
          const request = run("CMD_API_ACCOUNT_USER", {
            action: "create",
            add: "Submit",
            username,
            email: owner.email,
            passwd: password,
            passwd2: password,
            domain,
            package: packageOf(account),
            ip,
            notify: "no",
          });
          // An account of the same name may be someone else's.
          const isCreated = Effect.map(
            read("CMD_API_SHOW_USER_CONFIG", { user: username }, Config),
            (found) => found.domain === domain && found.email === owner.email,
          );
          yield* once(request, isCreated);
          return { username, data: {} };
        }),
        // There is no place for the reason.
        suspend: (account) => setSuspended(account, "Suspend"),
        unsuspend: (account) => setSuspended(account, "Unsuspend"),
        terminate: ({ username }) =>
          once(
            run("CMD_API_SELECT_USERS", { confirmed: "Confirm", delete: "yes", select0: username }),
            Effect.map(users("CMD_API_SHOW_USERS"), (names) => !Array.contains(names, username)),
          ),
        change: (account) =>
          run("CMD_API_MODIFY_USER", { action: "package", user: account.username, package: packageOf(account) }),
        setPassword: ({ password, username }) =>
          run("CMD_API_USER_PASSWD", { username, passwd: password, passwd2: password }),
        usage: ({ username }) =>
          Effect.map(
            Effect.all([
              read("CMD_API_SHOW_USER_USAGE", { user: username }, Used),
              read("CMD_API_SHOW_USER_CONFIG", { user: username }, Limits),
            ]),
            ([used, limits]) => ({
              diskMegabytes: Math.round(used.quota),
              diskLimit: limitOf(limits.quota),
              trafficMegabytes: Math.round(used.bandwidth),
              trafficLimit: limitOf(limits.bandwidth),
            }),
          ),
      };
    },
  }),
);
