/**
 * SiteWorx accounts of InterWorx, through the API of NodeWorx in XML-RPC.
 * Every call names a controller, an action and what the action is given. The
 * answer says in `status` whether it was done: 0 if so, else a code, and then
 * the reason in `payload`.
 *
 * InterWorx knows an account by its domain. An account takes a copy of the
 * limits of its package when it is made, and keeps them when the package
 * changes. So wsctl reads the package and sends all its limits, with those of
 * the options in their place, when it makes an account and when it changes one.
 */
import { Domain, Xml as Elements, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, pipe, Predicate, Record, Redacted, Schema, String, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

const Settings = Schema.Struct({ package: Setting.Line, ip: Setting.OptionalLine });

const accounts = "/nodeworx/siteworx";

/** Codes that say that InterWorx may do it later: it could not connect, is being maintained, or being activated. */
const later = [10, 507, 508];

/** What InterWorx writes for a limit that is none, as in the package that its documentation calls Unlimited. */
const unlimited = 999_999_999;

/** A whole number, which some answers write as a text. */
const Whole = Schema.Union([Schema.Int, Schema.FiniteFromString.check(Schema.isInt())]);
/** The same of a number with a fraction. */
const Decimal = Schema.Union([Schema.Finite, Schema.FiniteFromString]);

const Reply = Schema.Struct({ status: Whole, payload: Schema.optionalKey(Schema.Json) });

const Version = Schema.Struct({ version: Schema.NonEmptyString });

const WorkingUser = Schema.Struct({ userid: Whole });

/** An account, as all of them are listed. */
const Summary = Schema.Struct({
  siteworx_id: Whole,
  uniqname: Schema.String,
  /** In seconds since 1970. */
  date_created: Whole,
  status: Schema.String,
  /** The NodeWorx user that has it: the administrator or a reseller. */
  nodeworx_id: Whole,
  package_id: Whole,
  nickname: Schema.NullOr(Schema.String),
  email: Schema.String,
  domain: Schema.String,
});
type Summary = typeof Summary.Type;

const Packages = Schema.Array(Schema.Struct({ id: Whole, name: Schema.String }));

const Resellers = Schema.Array(Schema.Struct({ reseller_id: Whole, email: Schema.String }));

/** A package with its limits, which are numbers or switches. */
const Details = Schema.Array(
  Schema.StructWithRest(Schema.Struct({ name: Schema.String }), [Schema.Record(Schema.String, Schema.Unknown)]),
);

/** In megabytes. */
const Used = Schema.Array(
  Schema.Struct({
    domain: Schema.String,
    bandwidth_used: Decimal,
    bandwidth: Decimal,
    storage_used: Decimal,
    storage: Decimal,
  }),
);

/** What InterWorx calls the limits that options may set. */
const features = {
  disk: "OPT_STORAGE",
  traffic: "OPT_BANDWIDTH",
  domains: "OPT_SLAVE_DOMAINS",
  subdomains: "OPT_SUBDOMAINS",
  parkedDomains: "OPT_POINTER_DOMAINS",
  mailboxes: "OPT_EMAIL_BOXES",
  forwarders: "OPT_EMAIL_ALIASES",
  autoresponders: "OPT_EMAIL_AUTORESPONDERS",
  databases: "OPT_MYSQL_DBS",
  ftpAccounts: "OPT_FTP_ACCOUNTS",
  cgi: "OPT_CGI_ACCESS",
  cron: "OPT_CRONTAB",
  ssl: "OPT_SSL",
  dnsControl: "OPT_DNS_RECORDS",
} as const;

/** All limits of a package that an account is made or changed with. */
const packaged = [
  ...Record.values(features),
  "OPT_EMAIL_GROUPS",
  "OPT_MYSQL_DB_USERS",
  "OPT_BACKUP",
  "OPT_BURSTABLE",
  "OPT_SAVE_XFER_LOGS",
] as const;

const languages: Readonly<Partial<Record<Domain.Language, string>>> = {
  en: "en-us",
  de: "de",
  fr: "fr",
  "pt-BR": "pt",
  "zh-Hans": "zh",
};
const spoken = Struct.keys(languages);

/** A limit as InterWorx takes it. Traffic is in gigabytes there, and switches are 1 or 0. */
const said = (name: keyof typeof features, value: number | boolean | null): number => {
  if (value === null) return unlimited;
  if (typeof value === "boolean") return value ? 1 : 0;
  return name === "traffic" ? value / 1024 : value;
};

/** A limit as a package tells it. */
const Told = Schema.Union([Schema.Finite, Schema.Boolean, Schema.FiniteFromString]);

/**
 * All limits that an account is to have: those of its package, and those of
 * its options in their place. One that the package does not tell is left to
 * InterWorx.
 */
const limitsFor = (
  details: Readonly<Record<string, unknown>>,
  limited: Panel.Limits,
): Readonly<Record<string, number>> => {
  const read = Schema.decodeUnknownOption(Told);
  const fromPackage = Array.flatMap(packaged, (name) =>
    Option.match(read(details[name]), {
      onNone: () => [],
      onSome: (value) => [[name, typeof value === "boolean" ? (value ? 1 : 0) : value] as const],
    }),
  );
  const fromOptions = Array.flatMap(Struct.keys(features), (name) => {
    const value = limited[name];
    return value === undefined ? [] : [[features[name], said(name, value)] as const];
  });
  return Record.fromEntries([...fromPackage, ...fromOptions]);
};

/**
 * An API key as NodeWorx shows it, in lines of 60 characters between its
 * first and its last. A field of one line loses the breaks, so they are put
 * back.
 */
const keyIn = (secret: string): string => {
  const key = String.trim(secret);
  const [, begin, body, end] = /^(-----BEGIN [^-]+-----)([^\s-]+)(-----END [^-]+-----)$/.exec(key) ?? [];
  if (begin === undefined || body === undefined || end === undefined) return key;
  const lines = Array.map(Array.chunksOf(Array.fromIterable(body), 60), Array.join(""));
  return Array.join([begin, ...lines, end], "\n");
};

const nonsense = Failure.unreachable("The answer makes no sense.");

const decoded =
  <S extends Schema.Constraint>(schema: S) =>
  (payload: unknown): Effect.Effect<S["Type"], Failure.ModuleError, S["DecodingServices"]> =>
    Effect.catch(Schema.decodeUnknownEffect(schema)(payload), () => nonsense);

/** What a package allows, in megabytes and in numbers. */
const toldOf = (details: (typeof Details.Type)[number]): Panel.Package => {
  const most = (name: keyof typeof features) =>
    pipe(
      Schema.decodeUnknownOption(Decimal)(details[features[name]]),
      Option.map((value) => (value >= unlimited ? null : value)),
      Option.getOrUndefined,
    );
  const traffic = most("traffic");
  const others = most("domains");
  const disk = most("disk");
  return {
    name: details.name,
    limits: {
      disk: Predicate.isNumber(disk) ? Math.round(disk) : disk,
      traffic: Predicate.isNumber(traffic) ? Math.round(traffic * 1024) : traffic,
      // InterWorx counts only those beside the domain of the account.
      websites: Predicate.isNumber(others) ? others + 1 : others,
      mailboxes: most("mailboxes"),
      databases: most("databases"),
    },
  };
};

const domainOf = ({ domain }: Panel.Held) =>
  domain === null ? Failure.refused("An account of InterWorx needs a domain.") : Effect.succeed(domain);

/** In megabytes. Traffic without a limit is 999999999 gigabytes, which are told in megabytes. */
const limitOf = (megabytes: number): number | null => (megabytes >= unlimited ? null : megabytes);

const connect = (http: Http.Http["Service"], server: Panel.Reached) => {
  const { base, client } = Panel.endpoint(http, server);
  const secret = Redacted.value(server.secret);
  const key: Elements.Rpc.Value = String.isEmpty(server.username)
    ? keyIn(secret)
    : { email: server.username, password: secret };

  /** Has an action done, and tells what it answered. */
  const route = Effect.fn("InterWorx.route")(function* (
    controller: string,
    action: string,
    input: Readonly<Record<string, Elements.Rpc.Value>> = {},
  ) {
    const body = yield* Elements.Rpc.call("iworx.route", [key, controller, action, input]);
    const answer = yield* Http.exchange(
      client,
      HttpClientRequest.post(`${base}/xmlrpc`).pipe(HttpClientRequest.bodyText(body, "text/xml")),
    );
    if (!Http.isSuccess(answer)) return yield* Failure.unreachable(`InterWorx answered with status ${answer.status}.`);
    const { payload = null, status } = yield* Effect.flatMap(Elements.Rpc.valueIn(answer.text), decoded(Reply));
    if (status === 0) return payload;
    const reason = `${typeof payload === "string" && String.isNonEmpty(payload) ? payload : "InterWorx refused."} (status ${status})`;
    return yield* Array.contains(later, status) ? Failure.unreachable(reason) : Failure.refused(reason);
  });

  const ask = <S extends Schema.Constraint>(controller: string, action: string, schema: S) =>
    Effect.flatMap(route(controller, action), decoded(schema));

  const all = ask(accounts, "listAccounts", Schema.Array(Summary));

  /** The account of a domain, if InterWorx has it. */
  const find = (domain: string) =>
    Effect.map(
      all,
      Array.findFirst((summary) => summary.domain === domain),
    );

  return { all, ask, find, route };
};

const madeOn = (seconds: number) =>
  Domain.Days.ofInstant(DateTime.makeZonedUnsafe(seconds * 1000, { timeZone: "UTC" }));

const isActive = (summary: Summary): boolean => summary.status === "active";

const accountsOf = Effect.fn("InterWorx.accounts")(function* (http: Http.Http["Service"], server: Panel.Reached) {
  const { all, ask } = connect(http, server);
  // A reseller may not see the others.
  const others = Effect.catchIf(ask("/nodeworx/reseller", "listResellers", Resellers), Failure.isRefusal, () =>
    Effect.succeed([]),
  );
  const [{ userid }, summaries, packages, resellers] = yield* Effect.all(
    [
      ask("/nodeworx/users", "listWorkingUser", WorkingUser),
      all,
      ask("/nodeworx/packages", "listPackages", Packages),
      others,
    ],
    { concurrency: "unbounded" },
  );
  const packageOf = new Map(Array.map(packages, ({ id, name }) => [id, name] as const));
  const resellerOf = new Map(Array.map(resellers, ({ email, reseller_id }) => [reseller_id, email] as const));
  return Array.map(summaries, (summary): Panel.Listed => ({
    id: `${summary.siteworx_id}`,
    username: summary.uniqname,
    domain: Panel.hostIn(summary.domain),
    name: summary.nickname ?? "",
    company: "",
    email: Panel.emailIn(summary.email),
    // An account whose package was changed for it alone has one that is not listed.
    plan: packageOf.get(summary.package_id) ?? "",
    ip: "",
    suspended: !isActive(summary),
    since: madeOn(summary.date_created),
    reseller: summary.nodeworx_id === userid ? null : (resellerOf.get(summary.nodeworx_id) ?? `${summary.nodeworx_id}`),
    data: {},
  }));
});

export const interworx = Panel.make({
  settings: Settings,
  access: ["user", "key"],
  port: 2443,
  // Its databases and their users are named after it.
  usernameLength: 8,
  plan: "package",
  languages: spoken,
  options: [
    "package",
    "disk",
    "traffic",
    "domains",
    "subdomains",
    "parkedDomains",
    "mailboxes",
    "forwarders",
    "autoresponders",
    "databases",
    "ftpAccounts",
    "cgi",
    "cron",
    "ssl",
    "dnsControl",
  ],
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) => Effect.asVoid(connect(http, server).ask("/nodeworx/overview", "listVersion", Version)),
    accounts: (server) => accountsOf(http, server),
    packages: (server) =>
      Effect.map(connect(http, server).ask("/nodeworx/packages", "listDetails", Details), Array.map(toldOf)),
    open: (server, settings) => {
      const { ask, find, route } = connect(http, server);
      const ip = settings.ip || server.ip;
      const packageOf = ({ options }: Panel.Account): string => options["package"] || settings.package;

      /** The package of an account with the limits of its options in their place. */
      const packageFor = Effect.fn("InterWorx.packageFor")(function* (account: Panel.Account) {
        const limited = yield* Panel.limitsOf(account.options);
        const name = packageOf(account);
        const details = yield* ask("/nodeworx/packages", "listDetails", Details);
        const found = Array.findFirst(details, (one) => one.name === name);
        if (Option.isNone(found)) return yield* Failure.refused(`InterWorx has no package ${name}.`);
        return { packagetemplate: name, ...limitsFor(found.value, limited) };
      });

      /**
       * The account of a service, if it is there. One of the same domain may be someone else's, and the name is chosen
       * for one service alone.
       */
      const foundOf = (account: Panel.Held) =>
        Effect.map(
          Effect.flatMap(domainOf(account), find),
          Option.filter(({ uniqname }) => uniqname === account.username),
        );

      /** The domain of a service whose account is there. */
      const existing = Effect.fn("InterWorx.existing")(function* (account: Panel.Held) {
        const found = yield* foundOf(account);
        return Option.isSome(found)
          ? found.value.domain
          : yield* Failure.refused(`InterWorx has no account ${account.username} with the domain of the service.`);
      });

      return {
        earlier: (account) => Effect.map(foundOf(account), Option.as({ username: account.username, data: {} })),
        create: Effect.fn("InterWorx.create")(function* (account) {
          const { owner, password, username } = account;
          const domain = yield* domainOf(account);
          if (ip === "") return yield* Failure.refused("Neither the product nor the server has an IP address.");
          const limits = yield* packageFor(account);
          const language = languages[owner.language];
          const request = route(accounts, "add", {
            master_domain: domain,
            master_domain_ipv4: ip,
            uniqname: username,
            email: owner.email,
            password: Redacted.value(password),
            confirm_password: Redacted.value(password),
            ...(String.isNonEmpty(owner.name) ? { nickname: owner.name } : {}),
            ...(language === undefined ? {} : { language }),
            ...limits,
          });
          yield* Panel.once(request, Effect.map(foundOf(account), Option.isSome));
          return { username, data: {} };
        }),
        suspend: Effect.fn("InterWorx.suspend")(function* (account, reason) {
          const domain = yield* existing(account);
          yield* Panel.once(
            route(accounts, "suspend", { domain: [domain], ...(String.isNonEmpty(reason) ? { message: reason } : {}) }),
            Effect.map(
              foundOf(account),
              Option.exists((found) => !isActive(found)),
            ),
          );
        }),
        unsuspend: Effect.fn("InterWorx.unsuspend")(function* (account) {
          const domain = yield* existing(account);
          yield* Panel.once(
            route(accounts, "unsuspend", { domain: [domain] }),
            Effect.map(foundOf(account), Option.exists(isActive)),
          );
        }),
        terminate: Effect.fn("InterWorx.terminate")(function* (account) {
          const found = yield* foundOf(account);
          if (Option.isNone(found)) return;
          yield* Panel.once(
            route(accounts, "delete", { domain: [found.value.domain], confirm_action: [1] }),
            Effect.map(foundOf(account), Option.isNone),
          );
        }),
        change: Effect.fn("InterWorx.change")(function* (account) {
          const domain = yield* existing(account);
          yield* route(accounts, "edit", { domain, ...(yield* packageFor(account)) });
        }),
        // The account's own FTP account keeps the same password.
        setPassword: Effect.fn("InterWorx.setPassword")(function* (account) {
          const domain = yield* existing(account);
          const password = Redacted.value(account.password);
          yield* route(accounts, "edit", {
            domain,
            password,
            confirm_password: password,
            reset_passwords: ["FTP"],
          });
        }),
        usage: Effect.fn("InterWorx.usage")(function* (account) {
          const domain = yield* existing(account);
          const used = yield* ask(accounts, "listBandwidthAndStorageInMB", Used);
          const found = Array.findFirst(used, (one) => one.domain === domain);
          if (Option.isNone(found)) return yield* Failure.refused("InterWorx does not list the account.");
          const { bandwidth, bandwidth_used, storage, storage_used } = found.value;
          return {
            diskMegabytes: storage_used,
            diskLimit: limitOf(storage),
            trafficMegabytes: bandwidth_used,
            trafficLimit: limitOf(bandwidth),
          };
        }),
      };
    },
  })),
});
