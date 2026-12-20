/**
 * cPanel accounts, through version 1 of the API of WHM. Parameters are sent in
 * the body, so that no password is part of an address. An answer tells in
 * `metadata` whether WHM did what it was asked to, and if not, why.
 */
import { Array, DateTime, Effect, Option, Predicate, Redacted, Schema, SchemaTransformation, Struct } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import * as CalendarDate from "#domain/CalendarDate";

import { exchange, Http, json } from "../Http.ts";
import { refused } from "../ModuleError.ts";
import { type Account, define, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { once } from "./Once.ts";
import { emailIn, hostIn } from "./Reading.ts";

const usualPort = 2087;

const Outcome = Schema.Struct({ metadata: Schema.Struct({ result: Schema.Int, reason: Schema.String }) });

const Version = Schema.Struct({ data: Schema.Struct({ version: Schema.NonEmptyString }) });

const Accounts = Schema.Struct({
  data: Schema.Struct({
    acct: Schema.Array(
      Schema.Struct({
        user: Schema.String,
        domain: Schema.String,
        email: Schema.String,
        suspended: Schema.Literals([0, 1]),
      }),
    ),
  }),
});

/** All accounts, with what wsctl compares of them. */
const Listing = Schema.Struct({
  data: Schema.Struct({
    acct: Schema.Array(
      Schema.Struct({
        user: Schema.String,
        domain: Schema.String,
        email: Schema.String,
        plan: Schema.String,
        ip: Schema.String,
        suspended: Schema.Literals([0, 1]),
        /** In seconds since 1970. */
        unix_startdate: Schema.Int,
        /** Who has it: root, a reseller, or the account itself. */
        owner: Schema.String,
      }),
    ),
  }),
});

const megabytes = { "": 1, K: 1 / 1024, M: 1, G: 1024, T: 1024 * 1024 };

/** Whole megabytes, written as `150M`, `1.5G` or `150`. */
const Size = Schema.TemplateLiteralParser([
  Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  Schema.Literals(["", "K", "M", "G", "T"]),
]).pipe(
  Schema.decodeTo(
    Schema.Int,
    SchemaTransformation.transform({
      decode: ([number, unit]) => Math.round(number * megabytes[unit]),
      encode: (size) => [size, "M"] as const,
    }),
  ),
);

const Summary = Schema.Struct({
  data: Schema.Struct({
    acct: Schema.Tuple([
      Schema.Struct({ diskused: Size, disklimit: Schema.Union([Schema.Literal("unlimited"), Size]) }),
    ]),
  }),
});

const Session = Schema.Struct({
  data: Schema.Struct({
    url: Schema.URLFromString.check(
      Schema.makeFilter(({ protocol }) => protocol === "https:" || protocol === "http:", { expected: "a web address" }),
    ),
  }),
});

const connect = (http: Http["Service"], server: Server) => {
  const { base, client } = endpoint(http, server, usualPort);

  const run = Effect.fn("CPanel.run")(function* (name: string, parameters: UrlParams.Input) {
    const answer = yield* exchange(
      client,
      HttpClientRequest.post(`${base}/json-api/${name}`, { urlParams: { "api.version": 1 } }).pipe(
        HttpClientRequest.setHeader("Authorization", `whm ${server.username}:${Redacted.value(server.secret)}`),
        HttpClientRequest.bodyUrlParams(parameters),
      ),
    );
    const { metadata } = yield* json(Outcome)(answer).pipe(
      Effect.catchIf(
        () => answer.status === 401 || answer.status === 403,
        () => refused("WHM does not accept the user or the token."),
      ),
    );
    return metadata.result === 1 ? answer : yield* refused(metadata.reason);
  });

  const ask = <S extends Schema.Constraint>(name: string, parameters: UrlParams.Input, schema: S) =>
    Effect.flatMap(run(name, parameters), json(schema));

  /** An account as WHM knows it, if it does. */
  const find = (username: string) =>
    ask(
      "listaccts",
      { searchtype: "user", searchmethod: "exact", search: username, want: "user,domain,email,suspended" },
      Accounts,
    ).pipe(Effect.map(({ data }) => Array.findFirst(data.acct, ({ user }) => user === username)));

  return { run, ask, find };
};

export const cpanel: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("cpanel", {
    // Names may be longer, but their first eight characters must be unique on
    // a server, as the names of databases begin with them.
    usernameLength: 8,
    reservedPrefixes: ["test"],
    test: (server) => Effect.asVoid(connect(http, server).ask("version", {}, Version)),
    accounts: (server) =>
      connect(http, server)
        .ask("listaccts", { want: Array.join(Struct.keys(Listing.fields.data.fields.acct.value.fields), ",") }, Listing)
        .pipe(
          Effect.map(({ data }) =>
            Array.map(data.acct, ({ domain, email, ip, owner, plan, suspended, unix_startdate, user }) => ({
              id: user,
              username: user,
              domain: hostIn(domain),
              name: "",
              company: "",
              email: emailIn(email),
              plan,
              ip,
              suspended: suspended === 1,
              since: CalendarDate.ofInstant(DateTime.makeZonedUnsafe(unix_startdate * 1000, { timeZone: "UTC" })),
              reseller: Array.contains(["root", server.username, user], owner) ? null : owner,
              data: {},
            })),
          ),
        ),
    open: (server, settings) => {
      const { ask, find, run } = connect(http, server);
      const packageOf = ({ options }: Account): string => options["package"] || settings.package;
      return {
        create: Effect.fn("CPanel.create")(function* (account) {
          const { domain, owner, password, username } = account;
          if (Predicate.isNull(domain)) return yield* refused("An account of cPanel needs a domain.");
          const request = run("createacct", {
            username,
            domain,
            password,
            plan: packageOf(account),
            contactemail: owner.email,
            // Left out, the package decides.
            ip: settings.dedicatedIp ? "y" : undefined,
            reseller: settings.reseller ? 1 : undefined,
          });
          // An account of the same name may be someone else's.
          const isCreated = Effect.map(
            find(username),
            Option.exists((found) => found.domain === domain && found.email === owner.email),
          );
          yield* once(request, isCreated);
          return { username, data: {} };
        }),
        suspend: ({ username }, reason) =>
          once(
            run("suspendacct", { user: username, reason }),
            Effect.map(
              find(username),
              Option.exists(({ suspended }) => suspended === 1),
            ),
          ),
        unsuspend: ({ username }) =>
          once(
            run("unsuspendacct", { user: username }),
            Effect.map(
              find(username),
              Option.exists(({ suspended }) => suspended === 0),
            ),
          ),
        terminate: ({ username }) => once(run("removeacct", { username }), Effect.map(find(username), Option.isNone)),
        change: (account) => Effect.asVoid(run("changepackage", { user: account.username, pkg: packageOf(account) })),
        setPassword: ({ password, username }) => Effect.asVoid(run("passwd", { user: username, password })),
        usage: ({ username }) =>
          Effect.map(ask("accountsummary", { user: username }, Summary), ({ data }) => {
            const [{ disklimit, diskused }] = data.acct;
            return {
              diskMegabytes: diskused,
              diskLimit: disklimit === "unlimited" ? null : disklimit,
              trafficMegabytes: null,
              trafficLimit: null,
            };
          }),
        login: ({ username }) =>
          Effect.map(
            ask("create_user_session", { user: username, service: "cpaneld" }, Session),
            ({ data }) => data.url,
          ),
      };
    },
  }),
);
