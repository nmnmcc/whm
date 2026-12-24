/**
 * DirectAdmin accounts of users and of resellers, through its older interface
 * of commands. Those that change something are posted, so that no password is
 * part of an address. Answers are written like the fields of a form. One whose
 * `error` is not 0 is a refusal. Lists and settings have no `error`. What a
 * reseller uses is told only by the newer interface, in JSON.
 *
 * A reseller is suspended and deleted with all users that it made.
 */
import { Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, pipe, Predicate, Record, Redacted, Schema, String, Struct } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

/** The domain of a reseller is at the main address of the server, so a product cannot say another. */
const unaddressedReseller = Schema.makeFilter(
  ({ ip, reseller }: { readonly ip: string; readonly reseller: boolean }) =>
    !reseller || ip === "" || { path: ["ip"], issue: "no IP address for a reseller" },
  { expected: "no IP address for a reseller", problem: { _tag: "Unknown" } },
);

const Settings = Schema.Struct({ package: Setting.Line, ip: Setting.OptionalLine, reseller: Setting.Flag }).check(
  unaddressedReseller,
);

const usualPort = 2222;

const Verdict = Schema.Struct({
  error: Schema.optionalKey(Schema.String),
  text: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(Schema.String),
});

const Done = Schema.Struct({ error: Schema.Literal("0") });

/** Names, such as those of the accounts of the user that is signed in. There is no list if there are none. */
const Names = Schema.Struct({ list: Schema.optionalKey(Schema.Array(Schema.String)) });

const Usertype = Schema.Literals(["user", "reseller", "admin"]);

const Config = Schema.Struct({ domain: Schema.String, email: Schema.String, usertype: Usertype });

/** The same of an account that anyone may have made, at any time. */
const Listing = Schema.Struct({
  domain: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  ip: Schema.optionalKey(Schema.String),
  package: Schema.optionalKey(Schema.String),
  suspended: Schema.optionalKey(Schema.String),
  date_created: Schema.optionalKey(Schema.String),
  creator: Schema.optionalKey(Schema.String),
  usertype: Usertype,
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

/** The same of one that DirectAdmin may not tell. */
const toldOf = (limit: typeof Limit.Type | undefined) => (limit === undefined ? undefined : limitOf(limit));

/** What a package for users allows. */
const Package = Schema.Struct({
  quota: Schema.optional(Limit),
  bandwidth: Schema.optional(Limit),
  vdomains: Schema.optional(Limit),
  nemails: Schema.optional(Limit),
  mysql: Schema.optional(Limit),
});

/** What a reseller and its users use together, in bytes, and how much the reseller may. */
const Allocation = Schema.Struct({
  usage: Schema.Int,
  limit: Schema.Int,
  unlimited: Schema.optionalKey(Schema.Boolean),
});
const ResellerUsage = Schema.Struct({ quotaBytes: Allocation, bandwidthBytes: Allocation });

const megabytesOf = (bytes: number): number => Math.round(bytes / 1024 / 1024);

/** A login URL that DirectAdmin made. */
const LoginUrl = Schema.Struct({
  url: Schema.URLFromString.check(
    Schema.makeFilter(({ protocol }) => protocol === "https:" || protocol === "http:", { expected: "a web address" }),
  ),
});

/** Why the newer interface did not do something. */
const Problem = Schema.Struct({ type: Schema.String, message: Schema.optionalKey(Schema.String) });

/** A limit that is less than nothing is none. */
const allocatedOf = ({ limit, unlimited }: typeof Allocation.Type): number | null =>
  unlimited === true || limit < 0 ? null : megabytesOf(limit);

/** The commands that differ between the accounts of users and those of resellers. */
const commands = {
  user: { create: "CMD_API_ACCOUNT_USER", modify: "CMD_API_MODIFY_USER", list: "CMD_API_SHOW_USERS" },
  reseller: { create: "CMD_API_ACCOUNT_RESELLER", modify: "CMD_API_MODIFY_RESELLER", list: "CMD_API_SHOW_RESELLERS" },
} as const;

/**
 * What DirectAdmin calls the limits that it counts, in its configuration of a
 * user and where it customizes one. Each has a switch for no limit, such as
 * `uquota` for `quota`.
 */
const counted = {
  disk: "quota",
  traffic: "bandwidth",
  domains: "vdomains",
  subdomains: "nsubdomains",
  parkedDomains: "domainptr",
  mailboxes: "nemails",
  forwarders: "nemailf",
  mailingLists: "nemailml",
  autoresponders: "nemailr",
  databases: "mysql",
  ftpAccounts: "ftp",
} as const;

/** The same of what a user may do or not, which is ON or OFF. */
const allowed = {
  anonymousFtp: "aftp",
  cgi: "cgi",
  php: "php",
  shell: "ssh",
  cron: "cron",
  ssl: "ssl",
  spamFilter: "spam",
  dnsControl: "dnscontrol",
  systemInfo: "sysinfo",
} as const;

const Configuration = Schema.Record(Schema.String, Schema.String);

/**
 * The limits of a reseller that DirectAdmin sets one at a time. All others are
 * set only together, with everything else that the reseller may do, and so are
 * left to its package.
 */
const alone = { disk: "quota", traffic: "bandwidth" } as const;

const isAlone = (name: string): name is keyof typeof alone => name in alone;

/**
 * The limits that options set for a reseller. Those that DirectAdmin sets only
 * with all others cannot be set, as it does not say what all others are.
 */
const resellerLimitsOf = (options: Readonly<Record<string, string>>) =>
  Effect.flatMap(Panel.limitsOf(options), (limited) => {
    const others = Array.filter(Struct.keys(limited), (name) => !isAlone(name));
    return Array.isReadonlyArrayEmpty(others)
      ? Effect.succeed(limited)
      : Failure.unsupported(
          `DirectAdmin takes only the disk space and the traffic of a reseller, not ${Array.join(others, ", ")}.`,
        );
  });

/**
 * All limits of a user as customizing one sets them: those that options set,
 * and the rest as the user has them, as what is left out may be taken away.
 */
const customization = (
  limited: Panel.Limits,
  configuration: typeof Configuration.Type,
): Readonly<Record<string, string>> => {
  type Fields = ReadonlyArray<readonly [string, string]>;
  const count = (name: keyof typeof counted): Fields => {
    const field = counted[name];
    const value = limited[name];
    const text = value === undefined ? configuration[field] : value === null ? "unlimited" : `${value}`;
    if (text === undefined) return [];
    return text === "unlimited"
      ? [[`u${field}`, "ON"]]
      : [
          [field, text],
          [`u${field}`, "OFF"],
        ];
  };
  const allow = (name: keyof typeof allowed): Fields => {
    const field = allowed[name];
    const value = limited[name];
    const text = value === undefined ? configuration[field] : value === true ? "ON" : "OFF";
    return text === undefined ? [] : [[field, text]];
  };
  return Record.fromEntries([
    ...Array.flatMap(Struct.keys(counted), count),
    ...Array.flatMap(Struct.keys(allowed), allow),
  ]);
};

const fields =
  <S extends Schema.Constraint>(schema: S) =>
  ({ text }: Http.Answer): Effect.Effect<S["Type"], Failure.ModuleError, S["DecodingServices"]> =>
    Schema.decodeEffect(Schema.fromURLSearchParams(schema))(new URLSearchParams(String.trim(text))).pipe(
      Effect.mapError(() => new Failure.ModuleError({ reason: "Unreachable", detail: "The answer makes no sense." })),
    );

/** Instead of an error, someone who may not come in gets the page to sign in, often with a status of success. */
const isTurnedAway = ({ headers, status, text }: Http.Answer): boolean =>
  status === 401 ||
  status === 403 ||
  (Http.isSuccess({ status }) && String.startsWith("<")(String.trimStart(text))) ||
  String.toLowerCase(headers["x-directadmin"] ?? "") === "unauthorized";

const connect = (http: Http.Http["Service"], server: Panel.Server) => {
  const { base, client } = Panel.endpoint(http, server, usualPort);

  const answer = Effect.fn("DirectAdmin.answer")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answered = yield* Http.exchange(client, HttpClientRequest.basicAuth(request, server.username, server.secret));
    if (isTurnedAway(answered)) return yield* Failure.refused("DirectAdmin does not let this user in, or not do this.");
    return answered;
  });

  const send = Effect.fn("DirectAdmin.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answered = yield* answer(request);
    if (!Http.isSuccess(answered))
      return yield* Failure.unreachable(`DirectAdmin answered with status ${answered.status}.`);
    const { details = "", error = "0", text = "" } = yield* fields(Verdict)(answered);
    if (error === "0") return answered;
    return yield* Failure.refused(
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

  const namesFrom = (command: string) => Effect.map(read(command, {}, Names), ({ list = [] }) => list);

  /** What the newer interface answers at a path. It answers an account that it does not know with 404. */
  const ask = <S extends Schema.Constraint>(path: string, schema: S) =>
    Effect.flatMap(answer(HttpClientRequest.get(`${base}${path}`)), (answered) => {
      if (answered.status === 404) return Failure.refused("DirectAdmin does not know this account.");
      return Http.isSuccess(answered)
        ? Http.json(schema)(answered)
        : Failure.unreachable(`DirectAdmin answered with status ${answered.status}.`);
    });

  /** A login URL for the user who asks, which DirectAdmin keeps as one of their login keys. */
  const loginUrl = Effect.fn("DirectAdmin.loginUrl")(function* () {
    const answered = yield* answer(
      HttpClientRequest.post(`${base}/api/login-keys/urls`).pipe(
        HttpClientRequest.bodyJsonUnsafe({
          // It is bound to no address: the one that wsctl sees need not be the one that DirectAdmin sees.
          allowNetworks: [],
          // DirectAdmin reads the current password only in a session, but wants it in every request.
          currentPassword: Redacted.value(server.secret),
        }),
      ),
    );
    if (Http.isSuccess(answered)) return (yield* Http.json(LoginUrl)(answered)).url;
    if (answered.status === 404) return yield* Failure.unsupported("This version of DirectAdmin makes no login URLs.");
    const problem = yield* Effect.option(Http.json(Problem)(answered));
    const detail = Option.match(problem, {
      onNone: () => `DirectAdmin answered with status ${answered.status}.`,
      onSome: ({ message, type }) => message ?? type,
    });
    return yield* answered.status >= 500 ? Failure.unreachable(detail) : Failure.refused(detail);
  });

  return { ask, loginUrl, namesFrom, read, run };
};

/** The day in a moment such as `Thu Oct 12 15:18:50 2023`. */
const madeOn = (text: string) =>
  Option.getOrNull(
    Option.map(DateTime.make(`${text} UTC`), (at) => Domain.CalendarDate.make(DateTime.formatIsoDateUtc(at))),
  );

const accountsOf = Effect.fn("DirectAdmin.accounts")(function* (http: Http.Http["Service"], server: Panel.Server) {
  const { namesFrom, read } = connect(http, server);
  // A reseller may not ask for all accounts, and has only their own.
  const names = yield* Effect.catchIf(namesFrom("CMD_API_SHOW_ALL_USERS"), Failure.isRefusal, () =>
    namesFrom("CMD_API_SHOW_USERS"),
  );
  const resellers = yield* Effect.catchIf(namesFrom("CMD_API_SHOW_RESELLERS"), Failure.isRefusal, () =>
    Effect.succeed([]),
  );
  const accounts = yield* Effect.forEach(
    // Resellers are accounts too, whether or not the list of all users names them.
    Array.union(names, resellers),
    (username) =>
      Effect.map(read("CMD_API_SHOW_USER_CONFIG", { user: username }, Listing), (config) => ({ ...config, username })),
    { concurrency: 5 },
  );
  return pipe(
    accounts,
    Array.filter(({ usertype }) => usertype !== "admin"),
    Array.map(({ username, ...config }): Panel.Listed => {
      const { creator = "", date_created: created, domain = "", email = "", ip = "", package: plan = "" } = config;
      return {
        id: username,
        username,
        domain: Panel.hostIn(domain),
        name: "",
        company: "",
        email: Panel.emailIn(email),
        // A product that wsctl made from the package of a reseller would make users.
        plan: plan === changed || config.usertype === "reseller" ? "" : plan,
        ip,
        suspended: config.suspended === "yes",
        since: created === undefined ? null : madeOn(created),
        reseller: creator !== server.username && Array.contains(resellers, creator) ? creator : null,
        data: {},
      };
    }),
  );
});

/** DirectAdmin first names its packages, and then tells of each what it allows. */
const packagesOf = Effect.fn("DirectAdmin.packages")(function* (http: Http.Http["Service"], server: Panel.Server) {
  const { namesFrom, read } = connect(http, server);
  const command = "CMD_API_PACKAGES_USER";
  return yield* Effect.forEach(
    yield* namesFrom(command),
    (name) =>
      Effect.map(
        read(command, { package: name }, Package),
        ({ bandwidth, mysql, nemails, quota, vdomains }): Panel.Package => ({
          name,
          limits: {
            disk: toldOf(quota),
            traffic: toldOf(bandwidth),
            websites: toldOf(vdomains),
            mailboxes: toldOf(nemails),
            databases: toldOf(mysql),
          },
        }),
      ),
    { concurrency: 5 },
  );
});

export const directadmin = Panel.make({
  settings: Settings,
  access: ["user"],
  // The longest that DirectAdmin allows, unless its operator has raised it.
  usernameLength: 10,
  plan: "package",
  options: [
    "package",
    "disk",
    "traffic",
    "domains",
    "subdomains",
    "parkedDomains",
    "mailboxes",
    "forwarders",
    "mailingLists",
    "autoresponders",
    "databases",
    "ftpAccounts",
    "anonymousFtp",
    "cgi",
    "php",
    "shell",
    "cron",
    "ssl",
    "spamFilter",
    "dnsControl",
    "systemInfo",
  ],
  driver: Effect.map(Http.Http, (http) => ({
    // Both administrators and resellers may ask for their accounts.
    test: (server) => Effect.asVoid(connect(http, server).namesFrom("CMD_API_SHOW_USERS")),
    accounts: (server) => accountsOf(http, server),
    packages: (server) => packagesOf(http, server),
    signIn: (server) => connect(http, server).loginUrl(),
    open: (server, settings) => {
      const { ask, namesFrom, read, run } = connect(http, server);
      const { reseller } = settings;
      const kind = reseller ? "reseller" : "user";
      const command = commands[kind];
      // The domain of a reseller is at the main address of the server, as DirectAdmin takes no other for it.
      const ip = reseller ? "shared" : settings.ip || server.ip;
      const packageOf = ({ options }: Panel.Account): string => options["package"] || settings.package;
      const limitsFor = ({ options }: Panel.Account) =>
        reseller ? resellerLimitsOf(options) : Panel.limitsOf(options);
      // Without the definite commands, the one to suspend would switch between suspended and not.
      const setSuspended = ({ username }: Panel.Account, action: "dosuspend" | "dounsuspend") =>
        run("CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", [action]: "yes", select0: username });
      /** Gives a user the limits that its options set instead of those of its package, which it then no longer has. */
      const customize = Effect.fn("DirectAdmin.customize")(function* (username: string, limited: Panel.Limits) {
        if (Array.isReadonlyArrayEmpty(Struct.keys(limited))) return;
        const configuration = yield* read("CMD_API_SHOW_USER_CONFIG", { user: username }, Configuration);
        yield* run("CMD_API_MODIFY_USER", {
          action: "customize",
          user: username,
          ...customization(limited, configuration),
        });
      });
      /** Gives a reseller the limits that its options set, each on its own, and leaves the others to its package. */
      const single = (username: string, limited: Panel.Limits) =>
        Effect.forEach(
          Struct.keys(alone),
          (name) => {
            const value = limited[name];
            const field = alone[name];
            return value === undefined
              ? Effect.void
              : run("CMD_API_MODIFY_RESELLER", {
                  action: "single",
                  user: username,
                  ...(value === null ? { [`u${field}`]: "unlimited" } : { [field]: `${value}` }),
                });
          },
          { discard: true },
        );
      const limit = reseller ? single : customize;
      /** Whether an account is that of the service. One of the same name may be someone else's, or of another kind. */
      const isOf = ({ domain, owner, username }: Panel.Account) =>
        Effect.map(
          read("CMD_API_SHOW_USER_CONFIG", { user: username }, Config),
          (found) => found.domain === domain && found.email === owner.email && found.usertype === kind,
        );
      return {
        earlier: Effect.fn("DirectAdmin.earlier")(function* (account) {
          const isThere = Array.contains(yield* namesFrom(command.list), account.username) && (yield* isOf(account));
          return isThere ? Option.some({ username: account.username, data: {} }) : Option.none();
        }),
        create: Effect.fn("DirectAdmin.create")(function* (account) {
          const { domain, owner, password, username } = account;
          if (Predicate.isNull(domain)) return yield* Failure.refused("An account of DirectAdmin needs a domain.");
          if (ip === "") return yield* Failure.refused("Neither the product nor the server has an IP address.");
          const limited = yield* limitsFor(account);
          const request = run(command.create, {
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
          yield* Panel.once(request, isOf(account));
          yield* limit(username, limited);
          return { username, data: {} };
        }),
        // There is no place for the reason.
        suspend: (account) => setSuspended(account, "dosuspend"),
        unsuspend: (account) => setSuspended(account, "dounsuspend"),
        terminate: ({ username }) =>
          Panel.once(
            run("CMD_API_SELECT_USERS", { confirmed: "Confirm", delete: "yes", select0: username }),
            Effect.map(namesFrom(command.list), (names) => !Array.contains(names, username)),
          ),
        // The package brings its own limits, and the options then set theirs.
        change: Effect.fn("DirectAdmin.change")(function* (account) {
          const limited = yield* limitsFor(account);
          yield* run(command.modify, { action: "package", user: account.username, package: packageOf(account) });
          yield* limit(account.username, limited);
        }),
        setPassword: ({ password, username }) =>
          run("CMD_API_USER_PASSWD", { username, passwd: password, passwd2: password }),
        usage: ({ username }) =>
          reseller
            ? Effect.map(
                ask(`/api/resellers/${encodeURIComponent(username)}/usage`, ResellerUsage),
                ({ bandwidthBytes, quotaBytes }) => ({
                  diskMegabytes: megabytesOf(quotaBytes.usage),
                  diskLimit: allocatedOf(quotaBytes),
                  trafficMegabytes: megabytesOf(bandwidthBytes.usage),
                  trafficLimit: allocatedOf(bandwidthBytes),
                }),
              )
            : Effect.map(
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
  })),
});
