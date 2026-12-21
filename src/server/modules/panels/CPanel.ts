/**
 * cPanel accounts, through version 1 of the API of WHM. Parameters are sent in
 * the body, so that no password is part of an address. An answer tells in
 * `metadata` whether WHM did what it was asked to, and if not, why.
 */
import { Array, Effect, Option, Predicate, Record, Redacted, Schema, SchemaTransformation, String } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { exchange, Http, json } from "../Http.ts";
import { refused } from "../ModuleError.ts";
import { type Account, define, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { once } from "./Once.ts";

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

/** Which of the features of cPanel are switched on or off for one account, whatever its package says. */
const Features = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Literals([0, 1])));

const featureKey = "feature.";

/** The options that are about a feature: one that is empty or zero was not chosen. */
const featuresIn = ({ options }: Account) =>
  Record.fromEntries(
    Array.flatMap(Record.toEntries(options), ([key, value]) =>
      String.startsWith(featureKey)(key)
        ? [[String.slice(featureKey.length)(key), value === "" || value === "0" ? 0 : 1] as const]
        : [],
    ),
  );
/** The beginning of the names of the links of wsctl, which tells them from those of other programs. */
const ours = "billing_";

const Links = Schema.Struct({ data: Schema.Struct({ links: Schema.Array(Schema.Struct({ app: Schema.String })) }) });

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
    open: (server, settings) => {
      const { ask, find, run } = connect(http, server);
      const packageOf = ({ options }: Account): string => options["package"] || settings.package;
      const setFeatures = Effect.fn("CPanel.setFeatures")(function* (account: Account) {
        const features = featuresIn(account);
        if (Record.isEmptyRecord(features)) return;
        yield* run("add_override_features_for_user", {
          user: account.username,
          features: yield* Effect.orDie(Schema.encodeEffect(Features)(features)),
        });
      });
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
          yield* setFeatures(account);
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
        change: (account) =>
          Effect.andThen(
            run("changepackage", { user: account.username, pkg: packageOf(account) }),
            setFeatures(account),
          ),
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
        links: Effect.fn("CPanel.links")(function* ({ id, username }, links) {
          const { data } = yield* ask("list_integration_links", { user: username }, Links);
          const wanted = Array.map(links, ({ name }) => `${ours}${name}`);
          const stale = Array.filter(
            Array.map(data.links, ({ app }) => app),
            (app) => String.startsWith(ours)(app) && !Array.contains(wanted, app),
          );
          yield* Effect.forEach(stale, (app) => run("remove_integration_link", { user: username, app }), {
            discard: true,
          });
          // Made again, a link takes the place of the one before, with its new name and token.
          yield* Effect.forEach(
            links,
            ({ entrance, kind, label, name, page, token }, index) =>
              run("create_integration_link", {
                user: username,
                app: `${ours}${name}`,
                implements: kind,
                label,
                order: index + 1,
                url: page.href,
                autologin_token_url: entrance.href,
                token: Redacted.value(token),
                subscriber_unique_id: id,
              }),
            { discard: true },
          );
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
