/**
 * cPanel accounts, through version 1 of the API of WHM. Parameters are sent in
 * the body, so that no password is part of an address. An answer tells in
 * `metadata` whether WHM did what it was asked to, and if not, why.
 */
import { Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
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
  SchemaIssue,
} from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

const Whole = Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));

/**
 * The locales that cPanel brings along of the languages here. It has one for Portuguese too, but does not say what that is
 * called. A server can have more, which only the server knows.
 */
const locales: Readonly<Partial<Record<Domain.Language, string>>> = { en: "en", de: "de", ja: "ja" };
const spoken = Struct.keys(locales);

/** WHM limits the disk and the traffic of a reseller only together. */
const resourcesTogether = Schema.makeFilter(
  ({
    reseller,
    resellerDiskGigabytes: disk,
    resellerTrafficGigabytes: traffic,
  }: {
    readonly reseller: boolean;
    readonly resellerDiskGigabytes: number | null;
    readonly resellerTrafficGigabytes: number | null;
  }) =>
    !reseller ||
    (disk === null) === (traffic === null) || {
      path: [disk === null ? "resellerDiskGigabytes" : "resellerTrafficGigabytes"],
      issue: new SchemaIssue.MissingKey(undefined),
    },
  { expected: "limits of both disk and traffic", problem: { _tag: "Missing" } },
);

const ofResellers = { setting: "reseller", is: true, isDemanded: false };

const Settings = Setting.Struct({
  package: Setting.Line,
  dedicatedIp: Setting.Flag,
  reseller: Setting.Flag,
  /** What a reseller may have in all, its own accounts with those of its customers. Without a number, no limit. */
  resellerAccounts: Setting.when(ofResellers, Setting.optional(Whole)),
  resellerDiskGigabytes: Setting.when(ofResellers, Setting.optional(Whole)),
  resellerTrafficGigabytes: Setting.when(ofResellers, Setting.optional(Whole)),
  /** Whether a reseller may give its customers more disk and traffic than it has. */
  oversell: Setting.when(ofResellers, Setting.Flag),
  /** Whether the zone of the domain stays in its DNS when the account is deleted. */
  keepDns: Setting.Flag,
}).check(resourcesTogether);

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

/** A limit of a package. WHM writes it as a number or as a text, and sometimes leaves out one that is none. */
const Most = Schema.Union([
  Schema.Literal("unlimited"),
  Schema.Null,
  Schema.Int,
  Schema.FiniteFromString.check(Schema.isInt()),
]);
type Most = typeof Most.Type;

const Nameservers = Schema.Struct({ data: Schema.Struct({ nameservers: Schema.Array(Schema.String) }) });

const Packages = Schema.Struct({
  data: Schema.Struct({
    pkg: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        QUOTA: Schema.optional(Most),
        BWLIMIT: Schema.optional(Most),
        MAXADDON: Schema.optional(Most),
        MAXPOP: Schema.optional(Most),
        MAXSQL: Schema.optional(Most),
      }),
    ),
  }),
});

const countOf = (most: Most | undefined) => (most === "unlimited" ? null : most);

/** Nothing is as much as one wants where WHM counts megabytes. */
const sizeOf = (most: Most | undefined) => (most === 0 ? null : countOf(most));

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
const applications: Readonly<Record<Exclude<Panel.Shortcut, "webmail">, string>> = {
  mail: "Email_Accounts",
  files: "FileManager_Home",
  databases: "Database_MySQL",
  backups: "Backups_Home",
  domains: "Domains_AddonDomains",
};

/** Whether a function of cPanel's own API did what it was asked to through WHM, and if not, why. */
const Uapi = Schema.Struct({
  data: Schema.Struct({
    uapi: Schema.Struct({ status: Schema.Literals([0, 1]), errors: Schema.NullOr(Schema.Array(Schema.String)) }),
  }),
});

/** What such a function tells. */
const telling = <S extends Schema.Constraint>(data: S) =>
  Schema.Struct({ data: Schema.Struct({ uapi: Schema.Struct({ data }) }) });

/**
 * The mailboxes of an account, in bytes. A quota of nothing is none. The main
 * account of cPanel is among them, by its name and without an address.
 */
const Pops = telling(
  Schema.Array(
    Schema.Struct({
      email: Schema.String,
      used: Schema.Finite,
      quota: Schema.Finite,
      suspended_login: Schema.Literals([0, 1]),
      suspended_incoming: Schema.Literals([0, 1]),
    }).pipe(Schema.encodeKeys({ used: "_diskused", quota: "_diskquota" })),
  ),
);

/** From where to where mail is forwarded. The target can also be a program, or a failure with its text. */
const Forwarders = telling(Schema.Array(Schema.Struct({ dest: Schema.String, forward: Schema.String })));

/** What each domain does with the rest: `:fail:` with a text, `:blackhole:`, an address, or the name of the account. */
const DefaultAddresses = telling(Schema.Array(Schema.Struct({ domain: Schema.String, defaultaddress: Schema.String })));

const unmatchedIn = (value: string): Panel.Unmatched | null => {
  // cPanel tells what has blanks in quotes.
  const told = String.replaceAll(/^"|"$/g, "")(value);
  if (String.startsWith(":fail:")(told)) return { _tag: "Refused" };
  if (String.startsWith(":blackhole:")(told)) return { _tag: "Discarded" };
  return String.includes("@")(told) && !/[\s|:"]/.test(told) ? { _tag: "Kept", mailbox: told } : null;
};

/** What stands before the last @ of an address, and what behind it. */
const partsOf = (address: string) => ({
  email: String.replace(/@[^@]*$/, "")(address),
  domain: String.replace(/^.*@/, "")(address),
});

/** How far the clock of a server may be behind, in milliseconds. */
const behind = 120_000;

const Session = Schema.Struct({
  data: Schema.Struct({
    url: Schema.URLFromString.check(
      Schema.makeFilter(({ protocol }) => protocol === "https:" || protocol === "http:", { expected: "a web address" }),
    ),
  }),
});

/** The days of which there are backups on the server, by account. WHM writes some of them with a time, which is none. */
const Sets = Schema.Struct({
  data: Schema.Struct({
    backup_set: Schema.Array(Schema.Struct({ user: Schema.String, backup_date: Schema.Array(Schema.String) })),
  }),
});
const dayOf = (text: string) => Panel.dayIn(String.slice(0, 10)(text));

/** An account that goes back to a day. What a script on the server has brought back names neither. */
const Waiting = Schema.Struct({ user: Schema.optional(Schema.String), restore_point: Schema.optional(Schema.String) });
const isTask =
  (username: string, day: string) =>
  ({ restore_point, user }: typeof Waiting.Type) =>
    user === username && restore_point !== undefined && dayOf(restore_point) === day;
const Queue = Schema.Struct({
  data: Schema.Struct({
    pending: Schema.Array(Waiting),
    active: Schema.Array(Waiting),
  }),
});
/** WHM writes when it was finished in seconds since 1970. */
const Finished = Schema.Struct({
  data: Schema.Struct({
    restore_job: Schema.Array(
      Schema.Struct({
        restore_job: Waiting,
        status_info: Schema.Struct({
          finished: Schema.FiniteFromString,
          /** 1 if it was done, 2 if so with warnings, and 0 if it failed. */
          result: Schema.Int,
        }),
      }),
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
const featuresIn = ({ options }: Panel.Account) =>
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

const connect = (http: Http.Http["Service"], server: Panel.Reached) => {
  const { base, client } = Panel.endpoint(http, server);

  const run = Effect.fn("CPanel.run")(function* (name: string, parameters: UrlParams.Input) {
    const answer = yield* Http.exchange(
      client,
      HttpClientRequest.post(`${base}/json-api/${name}`, { urlParams: { "api.version": 1 } }).pipe(
        HttpClientRequest.setHeader("Authorization", `whm ${server.username}:${Redacted.value(server.secret)}`),
        HttpClientRequest.bodyUrlParams(parameters),
      ),
    );
    const { metadata } = yield* Http.json(Outcome)(answer).pipe(
      Effect.catchIf(
        () => answer.status === 401 || answer.status === 403,
        () => Failure.refused("WHM does not accept the user or the token."),
      ),
    );
    return metadata.result === 1 ? answer : yield* Failure.refused(metadata.reason);
  });

  const ask = <S extends Schema.Constraint>(name: string, parameters: UrlParams.Input, schema: S) =>
    Effect.flatMap(run(name, parameters), Http.json(schema));

  /** Has cPanel itself do something with the mail of an account, as its user. */
  const change = Effect.fn("CPanel.mail")(function* (
    username: string,
    name: string,
    parameters: Readonly<Record<string, string | number | undefined>>,
  ) {
    const answer = yield* run("uapi_cpanel", {
      "cpanel.user": username,
      "cpanel.module": "Email",
      "cpanel.function": name,
      ...parameters,
    });
    const { uapi } = (yield* Http.json(Uapi)(answer)).data;
    return uapi.status === 1 ? answer : yield* Failure.refused(Array.join(uapi.errors ?? [], " "));
  });

  /** An account as WHM knows it, if it does. */
  const find = (username: string) =>
    ask(
      "listaccts",
      { searchtype: "user", searchmethod: "exact", search: username, want: "user,domain,email,suspended" },
      Accounts,
    ).pipe(Effect.map(({ data }) => Array.findFirst(data.acct, ({ user }) => user === username)));

  /** The account of a service, if it was made. One of the same name may be someone else's. */
  const earlier = ({ domain, owner, username }: Panel.Account) =>
    Effect.map(
      find(username),
      Option.flatMap((found) =>
        found.domain === domain && found.email === owner.email ? Option.some({ username, data: {} }) : Option.none(),
      ),
    );

  /** Gives an account the limits that its options set instead of those of its package. */
  const limit = Effect.fn("CPanel.limit")(function* (username: string, { disk, traffic, ...others }: Panel.Limits) {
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

  /** Whether an account waits to go back to a day, or does so now. */
  const isWaiting = (username: string, day: string) =>
    Effect.map(ask("restore_queue_state", {}, Queue), ({ data }) =>
      Array.some([...data.active, ...data.pending], isTask(username, day)),
    );

  return { run, ask, change, earlier, find, isWaiting, limit };
};

export const cpanel = Panel.make({
  settings: Settings,
  access: ["user"],
  port: 2087,
  // Names may be longer, but their first eight characters must be unique on
  // a server, as the names of databases begin with them.
  usernameLength: 8,
  reservedPrefixes: ["test"],
  plan: "package",
  hasOwnAddress: Struct.get("dedicatedIp"),
  languages: spoken,
  options: [
    "package",
    "disk",
    "traffic",
    "domains",
    "subdomains",
    "parkedDomains",
    "mailboxes",
    "mailingLists",
    "databases",
    "ftpAccounts",
    "cgi",
    "shell",
  ],
  shortcuts: ["mail", "webmail", "files", "databases", "backups", "domains"],
  driver: Effect.map(Http.Http, (http) => ({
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
              domain: Panel.hostIn(domain),
              name: "",
              company: "",
              email: Panel.emailIn(email),
              plan,
              ip,
              suspended: suspended === 1,
              since: Domain.Days.ofInstant(DateTime.makeZonedUnsafe(unix_startdate * 1000, { timeZone: "UTC" })),
              reseller: Array.contains(["root", server.username, user], owner) ? null : owner,
              data: {},
            })),
          ),
        ),
    nameservers: (server) =>
      Effect.map(connect(http, server).ask("get_nameserver_config", {}, Nameservers), ({ data }) =>
        // Fields that were left blank in WHM are among them.
        Array.getSomes(Array.map(data.nameservers, (name) => Schema.decodeOption(Domain.HostName)(name))),
      ),
    packages: (server) =>
      Effect.map(connect(http, server).ask("listpkgs", {}, Packages), ({ data }) =>
        Array.map(data.pkg, ({ BWLIMIT, MAXADDON, MAXPOP, MAXSQL, name, QUOTA }): Panel.Package => {
          const added = countOf(MAXADDON);
          return {
            name,
            limits: {
              disk: sizeOf(QUOTA),
              traffic: sizeOf(BWLIMIT),
              // WHM counts only those beside the main domain of an account.
              websites: Predicate.isNumber(added) ? added + 1 : added,
              mailboxes: countOf(MAXPOP),
              databases: countOf(MAXSQL),
            },
          };
        }),
      ),
    open: (server, settings) => {
      const { ask, change, earlier, find, isWaiting, limit, run } = connect(http, server);
      const packageOf = ({ options }: Panel.Account): string => options["package"] || settings.package;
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
      const setFeatures = Effect.fn("CPanel.setFeatures")(function* (account: Panel.Account) {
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
          if (Predicate.isNull(domain)) return yield* Failure.refused("An account of cPanel needs a domain.");
          const limited = yield* Panel.limitsOf(account.options);
          const request = run("createacct", {
            username,
            domain,
            password,
            plan: packageOf(account),
            contactemail: owner.email,
            // Left out, the server decides.
            language: locales[owner.language],
            // Left out, the package decides.
            ip: settings.dedicatedIp ? "y" : undefined,
            reseller: settings.reseller ? 1 : undefined,
          });
          yield* Panel.once(request, Effect.map(earlier(account), Option.isSome));
          yield* limit(username, limited);
          yield* limitReseller(username);
          yield* setFeatures(account);
          return { username, data: {} };
        }),
        earlier,
        suspend: ({ username }, reason) =>
          Panel.once(
            run("suspendacct", { user: username, reason }),
            Effect.map(
              find(username),
              Option.exists(({ suspended }) => suspended === 1),
            ),
          ),
        unsuspend: ({ username }) =>
          Panel.once(
            run("unsuspendacct", { user: username }),
            Effect.map(
              find(username),
              Option.exists(({ suspended }) => suspended === 0),
            ),
          ),
        terminate: ({ username }) =>
          Panel.once(
            run("removeacct", { username, keepdns: settings.keepDns ? 1 : 0 }),
            Effect.map(find(username), Option.isNone),
          ),
        // The package brings its own limits, and the options then set theirs.
        change: Effect.fn("CPanel.change")(function* (account) {
          const limited = yield* Panel.limitsOf(account.options);
          yield* run("changepackage", { user: account.username, pkg: packageOf(account) });
          yield* limit(account.username, limited);
          yield* limitReseller(account.username);
          yield* setFeatures(account);
        }),
        setPassword: ({ password, username }) => Effect.asVoid(run("passwd", { user: username, password })),
        mail: {
          mailboxes: ({ username }) =>
            change(username, "list_pops_with_disk", {}).pipe(
              Effect.flatMap(Http.json(Pops)),
              Effect.map(({ data: { uapi } }) =>
                Array.filterMap(uapi.data, (pop) =>
                  String.includes("@")(pop.email)
                    ? Result.succeed({
                        address: pop.email,
                        usedMegabytes: pop.used / 2 ** 20,
                        quotaMegabytes: pop.quota === 0 ? null : pop.quota / 2 ** 20,
                        suspended: pop.suspended_login === 1 || pop.suspended_incoming === 1,
                      })
                    : Result.failVoid,
                ),
              ),
            ),
          forwards: ({ domain, username }) =>
            change(username, "list_forwarders", { domain: domain ?? undefined }).pipe(
              Effect.flatMap(Http.json(Forwarders)),
              Effect.map(({ data: { uapi } }) =>
                Array.getSomes(
                  Array.map(uapi.data, ({ dest, forward }) =>
                    Schema.decodeOption(Panel.SiteForward)({ mailbox: partsOf(dest).email, target: forward }),
                  ),
                ),
              ),
            ),
          unmatched: ({ domain, username }) =>
            change(username, "list_default_address", { user: username }).pipe(
              Effect.flatMap(Http.json(DefaultAddresses)),
              Effect.map(({ data: { uapi } }) =>
                Option.match(
                  Array.findFirst(uapi.data, (one) => one.domain === domain),
                  { onNone: () => null, onSome: ({ defaultaddress }) => unmatchedIn(defaultaddress) },
                ),
              ),
            ),
          addMailbox: ({ domain, username }, { name, password, quotaMegabytes }) =>
            Effect.asVoid(
              change(username, "add_pop", {
                email: name,
                domain: domain ?? undefined,
                password: Redacted.value(password),
                quota: quotaMegabytes ?? undefined,
              }),
            ),
          editMailbox: Effect.fn("CPanel.editMailbox")(function* ({ username }, address, { password, quotaMegabytes }) {
            const its = partsOf(address);
            yield* change(username, "edit_pop_quota", { ...its, quota: quotaMegabytes ?? 0 });
            if (password !== null) {
              yield* change(username, "passwd_pop", { ...its, password: Redacted.value(password) });
            }
          }),
          removeMailbox: ({ username }, address) => Effect.asVoid(change(username, "delete_pop", partsOf(address))),
          changeForwards: Effect.fn("CPanel.changeForwards")(function* ({ domain, username }, { added, removed }) {
            yield* Effect.forEach(
              added,
              ({ mailbox, target }) =>
                change(username, "add_forwarder", {
                  domain: domain ?? undefined,
                  email: mailbox,
                  fwdopt: "fwd",
                  fwdemail: target,
                }),
              { discard: true },
            );
            yield* Effect.forEach(
              removed,
              ({ mailbox, target }) =>
                change(username, "delete_forwarder", { address: `${mailbox}@${domain}`, forwarder: target }),
              { discard: true },
            );
          }),
          setUnmatched: ({ domain, username }, unmatched) =>
            Effect.asVoid(
              change(username, "set_default_address", {
                domain: domain ?? undefined,
                ...Panel.Unmatched.match(unmatched, {
                  Refused: () => ({ fwdopt: "fail", failmsgs: "No such person at this address" }),
                  Discarded: () => ({ fwdopt: "blackhole" }),
                  Kept: ({ mailbox }) => ({ fwdopt: "fwd", fwdemail: mailbox }),
                }),
              }),
            ),
        },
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
        // Only the server makes them, on the days that the operator has set up in WHM.
        backups: {
          // The mail of an account is among its files.
          always: ["files", "mail"],
          // It restores the account itself, and not only what is in it.
          passwords: ["files", "databases", "mail"],
          all: ({ username }) =>
            Effect.map(ask("backup_set_list", {}, Sets), ({ data }) => {
              const dates = Array.flatMap(data.backup_set, (set) => (set.user === username ? set.backup_date : []));
              return {
                backups: Array.map(
                  Array.filter(Array.map(dates, dayOf), Predicate.isNotNull),
                  (day): Panel.SiteBackup => ({
                    id: day,
                    madeAt: day,
                    parts: ["files", "databases", "mail"],
                    megabytes: null,
                  }),
                ),
                most: null,
              };
            }),
          restore: Effect.fn("CPanel.restore")(function* ({ username }, day, parts) {
            // What is asked for again after an answer was lost is not put into the queue twice.
            if (!(yield* isWaiting(username, day))) {
              yield* run("restore_queue_add_task", {
                user: username,
                restore_point: day,
                mysql: Array.contains(parts, "databases") ? 1 : 0,
                mail_config: 1,
                subdomains: 1,
                give_ip: settings.dedicatedIp ? 1 : 0,
              });
            }
            yield* run("restore_queue_activate", {});
          }),
          restored: Effect.fn("CPanel.restored")(function* ({ username }, day, since) {
            if (yield* isWaiting(username, day)) return "running";
            const { data: finished } = yield* ask("restore_queue_list_completed", {}, Finished);
            return Option.match(
              Array.findFirst(
                finished.restore_job,
                ({ restore_job, status_info }) =>
                  isTask(username, day)(restore_job) &&
                  status_info.finished * 1000 >= DateTime.toEpochMillis(since) - behind,
              ),
              { onNone: () => "running", onSome: ({ status_info }) => (status_info.result === 0 ? "failed" : "done") },
            );
          }),
        },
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
  })),
});
