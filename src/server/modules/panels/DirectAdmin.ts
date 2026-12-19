/**
 * DirectAdmin accounts, through its older interface of commands. Those that
 * change something are posted, so that no password is part of an address.
 * Answers are written like the fields of a form. One whose `error` is not 0
 * is a refusal. Lists and settings have no `error`.
 */
import { Array, Effect, pipe, Predicate, Schema, String } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { type Answer, exchange, Http, isSuccess } from "../Http.ts";
import { ModuleError, refused, unreachable } from "../ModuleError.ts";
import { type Account, define, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { once } from "./Once.ts";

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

  return { run, read };
};

export const directadmin: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("directadmin", {
    // The longest that DirectAdmin allows, unless its operator has raised it.
    usernameLength: 10,
    // Both administrators and resellers may ask for their accounts.
    test: (server) => Effect.asVoid(connect(http, server).read("CMD_API_SHOW_USERS", {}, Users)),
    open: (server, settings) => {
      const { read, run } = connect(http, server);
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
            Effect.map(read("CMD_API_SHOW_USERS", {}, Users), ({ list = [] }) => !Array.contains(list, username)),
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
