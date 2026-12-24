/**
 * Virtual servers of Virtualmin, through its remote API as the master
 * administrator. Each call runs one of its command-line programs with the
 * parameters as its options, and the answer in JSON says whether the program
 * succeeded: the first line of what a failed one wrote says why. Lists come
 * as objects whose values stand under their names in lower case, with
 * underscores for spaces.
 *
 * Each service is a top-level virtual server for its domain, with a user of
 * its own, made with the features and limits of a plan. Options choose
 * another plan, and change the limits of the owner besides it.
 */
import { Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, Predicate, Record, Redacted, Schema, String } from "effect";
import { HttpClientRequest } from "effect/http";

const Settings = Schema.Struct({ plan: Setting.Line });

const usualPort = 10000;

/** Whether a program ran and succeeded. Virtualmin runs none for an `error`, such as one it does not know. */
const Outcome = Schema.Struct({
  status: Schema.Literals(["success", "failure", "error"]),
  error: Schema.optional(Schema.NullOr(Schema.String)),
});

/** What a program wrote, if it lists nothing. */
const Written = Schema.Struct({ output: Schema.String });

/** Virtual servers as `list-domains` writes them with `multiline`, each under its domain. */
const Listing = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({ name: Schema.String, values: Schema.Record(Schema.String, Schema.Array(Schema.String)) }),
  ),
});
type Values = (typeof Listing.Type)["data"][number]["values"];

/** Where `create-login-link` signs in. */
const Link = Schema.URLFromString.check(
  Schema.makeFilter(({ protocol }) => protocol === "https:" || protocol === "http:", { expected: "a web address" }),
);

const nonsense = Failure.unreachable("The answer makes no sense.");

const valueOf = (values: Values, name: string): string | undefined =>
  Option.getOrUndefined(Option.flatMap(Record.get(values, name), Array.head));

const numberIn = (text: string | undefined): number | null =>
  text === undefined ? null : Option.getOrNull(Schema.decodeOption(Schema.FiniteFromString)(text));

const megabytesOf = (bytes: number): number => Math.round(bytes / 1024 / 1024);

/** Virtualmin counts quotas in blocks of a kilobyte, and writes `Unlimited` for none. */
const quotaOf = (blocks: string | undefined): number | null => {
  const counted = numberIn(blocks);
  return counted === null || counted === 0 ? null : Math.round(counted / 1024);
};

/** A limit of a plan, which Virtualmin writes as `Unlimited` if there is none. */
const mostOf = (text: string | undefined): number | null | undefined =>
  text === undefined ? undefined : numberIn(text);

/** A limit as an option tells it, for a program that takes a number of a unit, or a word for none. */
const amountOf = (limit: number | boolean | null, unit: number, none: string): string =>
  typeof limit === "number" ? `${limit * unit}` : none;

/** What `modify-limits` calls the limits that it counts. */
const counted = {
  domains: "max-realdoms",
  parkedDomains: "max-aliasdoms",
  mailboxes: "max-mailboxes",
  forwarders: "max-aliases",
  databases: "max-dbs",
} as const;

/** The disk of the server and that of its user in blocks of a kilobyte, and its traffic in bytes. */
const sizesOf = ({ disk, traffic }: Panel.Limits): Readonly<Record<string, string>> => ({
  ...(disk === undefined
    ? {}
    : { quota: amountOf(disk, 1024, "UNLIMITED"), uquota: amountOf(disk, 1024, "UNLIMITED") }),
  ...(traffic === undefined ? {} : { bw: amountOf(traffic, 1024 * 1024, "NONE") }),
});

const countsOf = (limits: Panel.Limits): Readonly<Record<string, string>> =>
  Record.fromEntries(
    Array.flatMap(Record.toEntries(counted), ([name, option]) => {
      const limit = limits[name];
      return limit === undefined ? [] : [[option, amountOf(limit, 1, "UNLIMITED")] as const];
    }),
  );

/** Virtualmin refuses a colon in a description, and would take a line break for the next argument. */
const descriptionOf = (name: string): string => String.trim(String.replace(/[\s:\p{Cc}]+/gu, " ")(name));

/** A reason on one line, as Virtualmin takes each line of a value for an argument of its own. */
const lineOf = String.replace(/\p{Cc}+/gu, " ");

const connect = (http: Http.Http["Service"], server: Panel.Server) => {
  const { base, client } = Panel.endpoint(http, server, usualPort);

  /** Runs a program. A parameter without a value is a flag. */
  const run = Effect.fn("Virtualmin.run")(function* (program: string, parameters: Readonly<Record<string, string>>) {
    // A value of several lines would give the program arguments that nobody meant.
    if (Array.some(Record.values(parameters), String.includes("\n"))) {
      return yield* Failure.refused("Virtualmin takes each line of a value for an argument of its own.");
    }
    const answer = yield* Http.exchange(
      client,
      HttpClientRequest.basicAuth(
        HttpClientRequest.post(`${base}/virtual-server/remote.cgi`).pipe(
          HttpClientRequest.bodyUrlParams({ program, json: "1", ...parameters }),
        ),
        server.username,
        server.secret,
      ),
    );
    if (answer.status === 401 || answer.status === 403) {
      return yield* Failure.refused(
        "Virtualmin does not let this user in. Only the master administrator may use its API.",
      );
    }
    if (!Http.isSuccess(answer)) return yield* Failure.unreachable(`Virtualmin answered with status ${answer.status}.`);
    const { error, status } = yield* Http.json(Outcome)(answer);
    return status === "success" ? answer : yield* Failure.refused(error ?? `Virtualmin did not run ${program}.`);
  });

  const write = (program: string, parameters: Readonly<Record<string, string>>) =>
    Effect.flatMap(run(program, parameters), (answer) =>
      Effect.map(Http.json(Written)(answer), ({ output }) => output),
    );

  const listed = (program: string, parameters: Readonly<Record<string, string>>) =>
    Effect.flatMap(run(program, { ...parameters, multiline: "" }), (answer) =>
      Effect.map(Http.json(Listing)(answer), ({ data }) => data),
    );

  const list = (parameters: Readonly<Record<string, string>>) => listed("list-domains", parameters);

  const plans = listed("list-plans", {});

  /** The values of a virtual server. Virtualmin refuses to show one that is not there. */
  const shown = (domain: string) =>
    Effect.flatMap(list({ domain }), (servers) =>
      Option.match(
        Array.findFirst(servers, ({ name }) => name === domain),
        { onNone: () => nonsense, onSome: ({ values }) => Effect.succeed(values) },
      ),
    );

  return { list, plans, run, shown, write };
};

const madeOn = (seconds: number) =>
  Domain.Days.ofInstant(DateTime.makeZonedUnsafe(seconds * 1000, { timeZone: "UTC" }));

const listedOf = ({ name, values }: (typeof Listing.Type)["data"][number]): Panel.Listed => {
  const created = numberIn(valueOf(values, "created_unix_time"));
  return {
    id: valueOf(values, "id") ?? name,
    username: valueOf(values, "username") ?? "",
    domain: Panel.hostIn(name),
    name: valueOf(values, "description") ?? "",
    company: "",
    email: Panel.emailIn(valueOf(values, "contact_email") ?? ""),
    plan: valueOf(values, "plan") ?? "",
    // Such as 192.0.2.10 (Shared).
    ip: String.split(" ")(valueOf(values, "ip_address") ?? "")[0],
    suspended: Record.has(values, "disabled"),
    since: created === null ? null : madeOn(created),
    reseller: valueOf(values, "reseller") ?? null,
    data: {},
  };
};

/** Plans come like virtual servers. Their name is an ID, and what they are called is one of their values. */
const packageOf = ({ name, values }: (typeof Listing.Type)["data"][number]): Panel.Package => {
  const domains = mostOf(valueOf(values, "maximum_doms"));
  const traffic = mostOf(valueOf(values, "maximum_bw"));
  return {
    name: valueOf(values, "name") ?? name,
    limits: {
      disk: quotaOf(valueOf(values, "server_block_quota")),
      // Virtualmin counts bytes, and takes nothing for no limit.
      traffic: Predicate.isNumber(traffic) ? (traffic === 0 ? null : megabytesOf(traffic)) : traffic,
      // An account always has the domain that it was made for.
      websites: Predicate.isNumber(domains) ? Math.max(1, domains) : domains,
      mailboxes: mostOf(valueOf(values, "maximum_mailbox")),
      databases: mostOf(valueOf(values, "maximum_dbs")),
    },
  };
};

const domainOf = ({ domain }: Panel.Held): Effect.Effect<string, Failure.ModuleError> =>
  domain === null ? Failure.refused("Virtualmin makes every virtual server for a domain.") : Effect.succeed(domain);

/** A server of the same domain may be someone else's. The user is chosen for one service alone. */
const isOf =
  ({ username }: Panel.Held) =>
  (values: Values) =>
    valueOf(values, "username") === username;

export const virtualmin = Panel.make({
  settings: Settings,
  access: ["user"],
  // Its databases and their users are named after it.
  usernameLength: 16,
  plan: "plan",
  options: ["plan", "disk", "traffic", "domains", "parkedDomains", "mailboxes", "forwarders", "databases"],
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) => Effect.asVoid(connect(http, server).run("info", { search: "host" })),
    accounts: (server) => Effect.map(connect(http, server).list({ toplevel: "" }), Array.map(listedOf)),
    packages: (server) => Effect.map(connect(http, server).plans, Array.map(packageOf)),
    open: (server, settings) => {
      const { list, run, shown, write } = connect(http, server);
      const planOf = ({ options }: Panel.Account): string => options["plan"] || settings.plan;
      const isDisabled = (domain: string) => Effect.map(shown(domain), (values) => Record.has(values, "disabled"));

      const earlier = (account: Panel.Account) =>
        Effect.map(list({ toplevel: "" }), (servers) =>
          Array.some(servers, ({ name, values }) => name === account.domain && isOf(account)(values))
            ? Option.some({ username: account.username, data: {} })
            : Option.none(),
        );

      /** The virtual server of a service, by its domain. */
      const existing = Effect.fn("Virtualmin.existing")(function* (account: Panel.Held) {
        const domain = yield* domainOf(account);
        const values = yield* shown(domain);
        return isOf(account)(values)
          ? { domain, values }
          : yield* Failure.refused(`The virtual server ${domain} does not belong to the user ${account.username}.`);
      });

      /** Sets what the options limit besides the plan. */
      const limit = Effect.fn("Virtualmin.limit")(function* (domain: string, { options }: Panel.Account) {
        const limits = yield* Panel.limitsOf(options);
        const sizes = sizesOf(limits);
        if (!Record.isEmptyRecord(sizes)) yield* run("modify-domain", { domain, ...sizes });
        const counts = countsOf(limits);
        if (!Record.isEmptyRecord(counts)) yield* run("modify-limits", { domain, ...counts });
      });

      return {
        create: Effect.fn("Virtualmin.create")(function* (account) {
          const domain = yield* domainOf(account);
          const { owner, username } = account;
          const description = descriptionOf(owner.name);
          yield* Panel.once(
            run("create-domain", {
              domain,
              user: username,
              pass: Redacted.value(account.password),
              email: owner.email,
              ...(description === "" ? {} : { desc: description }),
              plan: planOf(account),
              "features-from-plan": "",
              "limits-from-plan": "",
            }),
            Effect.map(shown(domain), isOf(account)),
          );
          yield* limit(domain, account);
          return { username, data: {} };
        }),
        earlier,
        suspend: Effect.fn("Virtualmin.suspend")(function* (account, reason) {
          const { domain } = yield* existing(account);
          const why = String.trim(lineOf(reason));
          yield* Panel.once(run("disable-domain", { domain, ...(why === "" ? {} : { why }) }), isDisabled(domain));
        }),
        unsuspend: Effect.fn("Virtualmin.unsuspend")(function* (account) {
          const { domain } = yield* existing(account);
          yield* Panel.once(
            run("enable-domain", { domain }),
            Effect.map(isDisabled(domain), (disabled) => !disabled),
          );
        }),
        terminate: Effect.fn("Virtualmin.terminate")(function* (account) {
          const domain = yield* domainOf(account);
          const isGone = Effect.map(earlier(account), Option.isNone);
          if (!(yield* isGone)) yield* Panel.once(run("delete-domain", { domain }), isGone);
        }),
        change: Effect.fn("Virtualmin.change")(function* (account) {
          const { domain } = yield* existing(account);
          // Its features stay, as turning one off deletes what it holds.
          yield* run("modify-domain", { domain, "apply-plan": planOf(account) });
          yield* limit(domain, account);
        }),
        setPassword: Effect.fn("Virtualmin.setPassword")(function* (account) {
          const { domain } = yield* existing(account);
          yield* run("modify-domain", { domain, pass: Redacted.value(account.password) });
        }),
        usage: Effect.fn("Virtualmin.usage")(function* (account) {
          const { values } = yield* existing(account);
          const used = numberIn(valueOf(values, "server_byte_quota_used"));
          if (used === null)
            return yield* Failure.unsupported("Virtualmin tells what a server uses only where it has quotas.");
          const traffic = numberIn(valueOf(values, "bandwidth_byte_usage"));
          const trafficLimit = numberIn(valueOf(values, "bandwidth_byte_limit"));
          return {
            diskMegabytes: megabytesOf(used),
            diskLimit: quotaOf(valueOf(values, "server_block_quota")),
            trafficMegabytes: traffic === null ? null : megabytesOf(traffic),
            trafficLimit: trafficLimit === null ? null : megabytesOf(trafficLimit),
          };
        }),
        login: Effect.fn("Virtualmin.login")(function* (account) {
          const { domain } = yield* existing(account);
          const output = yield* write("create-login-link", { domain });
          const links = Array.map(String.split("\n")(output), (line) => Schema.decodeOption(Link)(String.trim(line)));
          return yield* Option.match(Array.head(Array.getSomes(links)), {
            onNone: () => nonsense,
            onSome: Effect.succeed,
          });
        }),
      };
    },
  })),
});
