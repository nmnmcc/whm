/**
 * cPanel accounts, through version 1 of the API of WHM. Parameters are sent in
 * the body, so that no password is part of an address. An answer tells in
 * `metadata` whether WHM did what it was asked to, and if not, why.
 */
import {
  Array,
  DateTime,
  Effect,
  Option,
  Predicate,
  Record,
  Redacted,
  Result,
  Schema,
  SchemaTransformation,
  String,
  Struct,
} from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import * as CalendarDate from "#domain/CalendarDate";
import type { Shortcut } from "#domain/Modules";

import { exchange, Http, json } from "../Http.ts";
import { refused } from "../ModuleError.ts";
import { type Account, define, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { type Limits, limitsOf } from "./Limits.ts";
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

const megabytesOf = (gigabytes: number | null) => (gigabytes === null ? undefined : gigabytes * 1024);

/** The applications of cPanel that a session can lead to directly. */
const applications: Readonly<Record<Exclude<Shortcut, "webmail">, string>> = {
  mail: "Email_Accounts",
  files: "FileManager_Home",
  databases: "Database_MySQL",
  backups: "Backups_Home",
  domains: "Domains_AddonDomains",
};

/** What a function of cPanel's own API answers through WHM. */
const Uapi = Schema.Struct({
  data: Schema.Struct({
    uapi: Schema.Struct({ status: Schema.Literals([0, 1]), errors: Schema.NullOr(Schema.Array(Schema.String)) }),
  }),
});

/**
 * The mailboxes of an account, as `Email::list_pops_with_disk` tells them, in
 * bytes. A quota of nothing is none. The main account of cPanel is among them,
 * by its name and without an address.
 */
const Pops = Schema.Struct({
  data: Schema.Struct({
    uapi: Schema.Struct({
      status: Schema.Literals([0, 1]),
      errors: Schema.NullOr(Schema.Array(Schema.String)),
      data: Schema.NullOr(
        Schema.Array(
          Schema.Struct({
            email: Schema.String,
            used: Schema.Finite,
            quota: Schema.Finite,
            suspended_login: Schema.Literals([0, 1]),
            suspended_incoming: Schema.Literals([0, 1]),
          }).pipe(Schema.encodeKeys({ used: "_diskused", quota: "_diskquota" })),
        ),
      ),
    }),
  }),
});

const Session = Schema.Struct({
  data: Schema.Struct({
    url: Schema.URLFromString.check(
      Schema.makeFilter(({ protocol }) => protocol === "https:" || protocol === "http:", { expected: "a web address" }),
    ),
  }),
});

/** What `modifyacct` calls the limits that are not sizes. */
const counted = {
  domains: "MAXADDON",
  subdomains: "MAXSUB",
  parkedDomains: "MAXPARK",
  mailboxes: "MAXPOP",
  mailingLists: "MAXLST",
  databases: "MAXSQL",
  ftpAccounts: "MAXFTP",
  cgi: "HASCGI",
  shell: "HASSHELL",
} as const;

/** A limit as WHM writes it. */
const said = (value: number | boolean | null): string =>
  value === null ? "unlimited" : typeof value === "boolean" ? (value ? "1" : "0") : `${value}`;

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

  /** The account of a service, if it was made. One of the same name may be someone else's. */
  const earlier = ({ domain, owner, username }: Account) =>
    Effect.map(
      find(username),
      Option.flatMap((found) =>
        found.domain === domain && found.email === owner.email ? Option.some({ username, data: {} }) : Option.none(),
      ),
    );

  /** Gives an account the limits that its options set instead of those of its package. */
  const limit = Effect.fn("CPanel.limit")(function* (username: string, { disk, traffic, ...others }: Limits) {
    if (disk !== undefined) yield* run("editquota", { user: username, quota: said(disk) });
    if (traffic !== undefined) yield* run("limitbw", { user: username, bwlimit: said(traffic) });
    const changes = Array.flatMap(Struct.keys(counted), (name) => {
      const value = others[name];
      return value === undefined ? [] : [[counted[name], said(value)] as const];
    });
    if (Array.isReadonlyArrayNonEmpty(changes)) {
      yield* run("modifyacct", { user: username, ...Record.fromEntries(changes) });
    }
  });

  return { run, ask, earlier, find, limit };
};

export const cpanel: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("cpanel", {
    // Names may be longer, but their first eight characters must be unique on
    // a server, as the names of databases begin with them.
    usernameLength: 8,
    reservedPrefixes: ["test"],
    test: (server) => Effect.asVoid(connect(http, server).ask("version", {}, Version)),
    signIn: (server) =>
      Effect.map(
        connect(http, server).ask("create_user_session", { user: server.username, service: "whostmgrd" }, Session),
        ({ data }) => data.url,
      ),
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
      const { ask, earlier, find, limit, run } = connect(http, server);
      const packageOf = ({ options }: Account): string => options["package"] || settings.package;
      const oversold = settings.oversell ? 1 : 0;
      // What a reseller may have in all, set again at every change as the product may have new limits.
      const limitReseller = (user: string) =>
        settings.reseller
          ? run("setresellerlimits", {
              user,
              enable_account_limit: settings.resellerAccounts === null ? 0 : 1,
              account_limit: settings.resellerAccounts ?? undefined,
              enable_resource_limits: settings.resellerDiskGigabytes === null ? 0 : 1,
              diskspace_limit: megabytesOf(settings.resellerDiskGigabytes),
              bandwidth_limit: megabytesOf(settings.resellerTrafficGigabytes),
              enable_overselling: oversold,
              enable_overselling_diskspace: oversold,
              enable_overselling_bandwidth: oversold,
            })
          : Effect.void;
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
          const limited = yield* limitsOf(account.options);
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
          yield* once(request, Effect.map(earlier(account), Option.isSome));
          yield* limit(username, limited);
          yield* limitReseller(username);
          yield* setFeatures(account);
          return { username, data: {} };
        }),
        earlier,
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
        terminate: ({ username }) =>
          once(
            run("removeacct", { username, keepdns: settings.keepDns ? 1 : 0 }),
            Effect.map(find(username), Option.isNone),
          ),
        // The package brings its own limits, and the options then set theirs.
        change: Effect.fn("CPanel.change")(function* (account) {
          const limited = yield* limitsOf(account.options);
          yield* run("changepackage", { user: account.username, pkg: packageOf(account) });
          yield* limit(account.username, limited);
          yield* limitReseller(account.username);
          yield* setFeatures(account);
        }),
        setPassword: ({ password, username }) => Effect.asVoid(run("passwd", { user: username, password })),
        addMailbox: ({ domain, username }, { name, password, quotaMegabytes }) =>
          Effect.flatMap(
            ask(
              "uapi_cpanel",
              {
                "cpanel.user": username,
                "cpanel.module": "Email",
                "cpanel.function": "add_pop",
                email: name,
                domain: domain ?? undefined,
                password: Redacted.value(password),
                quota: quotaMegabytes ?? undefined,
              },
              Uapi,
            ),
            ({ data: { uapi } }) => (uapi.status === 1 ? Effect.void : refused(Array.join(uapi.errors ?? [], " "))),
          ),
        mailboxes: ({ username }) =>
          Effect.flatMap(
            ask(
              "uapi_cpanel",
              { "cpanel.user": username, "cpanel.module": "Email", "cpanel.function": "list_pops_with_disk" },
              Pops,
            ),
            ({ data: { uapi } }) =>
              uapi.status === 1
                ? Effect.succeed(
                    Array.filterMap(uapi.data ?? [], (pop) =>
                      String.includes("@")(pop.email)
                        ? Result.succeed({
                            address: pop.email,
                            usedMegabytes: pop.used / 2 ** 20,
                            quotaMegabytes: pop.quota === 0 ? null : pop.quota / 2 ** 20,
                            suspended: pop.suspended_login === 1 || pop.suspended_incoming === 1,
                          })
                        : Result.failVoid,
                    ),
                  )
                : refused(Array.join(uapi.errors ?? [], " ")),
          ),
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
        login: ({ username }, to) =>
          Effect.map(
            ask(
              "create_user_session",
              to === "webmail"
                ? { user: username, service: "webmaild" }
                : { user: username, service: "cpaneld", ...(to === null ? {} : { app: applications[to] }) },
              Session,
            ),
            ({ data }) => data.url,
          ),
      };
    },
  }),
);
