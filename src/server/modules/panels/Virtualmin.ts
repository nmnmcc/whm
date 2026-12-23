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
import { Array, DateTime, Effect, Option, Record, Redacted, Schema, String } from "effect";
import { HttpClientRequest } from "effect/http";

import * as CalendarDate from "#domain/CalendarDate";

import { exchange, Http, isSuccess, json } from "../Http.ts";
import { type ModuleError, refused, unreachable, unsupported } from "../ModuleError.ts";
import { type Account, define, type Held, type Listed, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { type Limits, limitsOf } from "./Limits.ts";
import { once } from "./Once.ts";
import { emailIn, hostIn } from "./Reading.ts";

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

const nonsense = unreachable("The answer makes no sense.");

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
const sizesOf = ({ disk, traffic }: Limits): Readonly<Record<string, string>> => ({
  ...(disk === undefined
    ? {}
    : { quota: amountOf(disk, 1024, "UNLIMITED"), uquota: amountOf(disk, 1024, "UNLIMITED") }),
  ...(traffic === undefined ? {} : { bw: amountOf(traffic, 1024 * 1024, "NONE") }),
});

const countsOf = (limits: Limits): Readonly<Record<string, string>> =>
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

const connect = (http: Http["Service"], server: Server) => {
  const { base, client } = endpoint(http, server, usualPort);

  /** Runs a program. A parameter without a value is a flag. */
  const run = Effect.fn("Virtualmin.run")(function* (program: string, parameters: Readonly<Record<string, string>>) {
    // A value of several lines would give the program arguments that nobody meant.
    if (Array.some(Record.values(parameters), String.includes("\n"))) {
      return yield* refused("Virtualmin takes each line of a value for an argument of its own.");
    }
    const answer = yield* exchange(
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
      return yield* refused("Virtualmin does not let this user in. Only the master administrator may use its API.");
    }
    if (!isSuccess(answer)) return yield* unreachable(`Virtualmin answered with status ${answer.status}.`);
    const { error, status } = yield* json(Outcome)(answer);
    return status === "success" ? answer : yield* refused(error ?? `Virtualmin did not run ${program}.`);
  });

  const write = (program: string, parameters: Readonly<Record<string, string>>) =>
    Effect.flatMap(run(program, parameters), (answer) => Effect.map(json(Written)(answer), ({ output }) => output));

  const list = (parameters: Readonly<Record<string, string>>) =>
    Effect.flatMap(run("list-domains", { ...parameters, multiline: "" }), (answer) =>
      Effect.map(json(Listing)(answer), ({ data }) => data),
    );

  /** The values of a virtual server. Virtualmin refuses to show one that is not there. */
  const shown = (domain: string) =>
    Effect.flatMap(list({ domain }), (servers) =>
      Option.match(
        Array.findFirst(servers, ({ name }) => name === domain),
        { onNone: () => nonsense, onSome: ({ values }) => Effect.succeed(values) },
      ),
    );

  return { list, run, shown, write };
};

const madeOn = (seconds: number) =>
  CalendarDate.ofInstant(DateTime.makeZonedUnsafe(seconds * 1000, { timeZone: "UTC" }));

const listedOf = ({ name, values }: (typeof Listing.Type)["data"][number]): Listed => {
  const created = numberIn(valueOf(values, "created_unix_time"));
  return {
    id: valueOf(values, "id") ?? name,
    username: valueOf(values, "username") ?? "",
    domain: hostIn(name),
    name: valueOf(values, "description") ?? "",
    company: "",
    email: emailIn(valueOf(values, "contact_email") ?? ""),
    plan: valueOf(values, "plan") ?? "",
    // Such as 192.0.2.10 (Shared).
    ip: String.split(" ")(valueOf(values, "ip_address") ?? "")[0],
    suspended: Record.has(values, "disabled"),
    since: created === null ? null : madeOn(created),
    reseller: valueOf(values, "reseller") ?? null,
    data: {},
  };
};

const domainOf = ({ domain }: Held): Effect.Effect<string, ModuleError> =>
  domain === null ? refused("Virtualmin makes every virtual server for a domain.") : Effect.succeed(domain);

/** A server of the same domain may be someone else's. The user is chosen for one service alone. */
const isOf =
  ({ username }: Held) =>
  (values: Values) =>
    valueOf(values, "username") === username;

export const virtualmin = Effect.map(Http, (http) =>
  define("virtualmin", {
    // Its databases and their users are named after it.
    usernameLength: 16,
    test: (server) => Effect.asVoid(connect(http, server).run("info", { search: "host" })),
    accounts: (server) => Effect.map(connect(http, server).list({ toplevel: "" }), Array.map(listedOf)),
    open: (server, settings) => {
      const { list, run, shown, write } = connect(http, server);
      const planOf = ({ options }: Account): string => options["plan"] || settings.plan;
      const isDisabled = (domain: string) => Effect.map(shown(domain), (values) => Record.has(values, "disabled"));

      const earlier = (account: Account) =>
        Effect.map(list({ toplevel: "" }), (servers) =>
          Array.some(servers, ({ name, values }) => name === account.domain && isOf(account)(values))
            ? Option.some({ username: account.username, data: {} })
            : Option.none(),
        );

      /** The virtual server of a service, by its domain. */
      const existing = Effect.fn("Virtualmin.existing")(function* (account: Held) {
        const domain = yield* domainOf(account);
        const values = yield* shown(domain);
        return isOf(account)(values)
          ? { domain, values }
          : yield* refused(`The virtual server ${domain} does not belong to the user ${account.username}.`);
      });

      /** Sets what the options limit besides the plan. */
      const limit = Effect.fn("Virtualmin.limit")(function* (domain: string, { options }: Account) {
        const limits = yield* limitsOf(options);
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
          yield* once(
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
          yield* once(run("disable-domain", { domain, ...(why === "" ? {} : { why }) }), isDisabled(domain));
        }),
        unsuspend: Effect.fn("Virtualmin.unsuspend")(function* (account) {
          const { domain } = yield* existing(account);
          yield* once(
            run("enable-domain", { domain }),
            Effect.map(isDisabled(domain), (disabled) => !disabled),
          );
        }),
        terminate: Effect.fn("Virtualmin.terminate")(function* (account) {
          const domain = yield* domainOf(account);
          const isGone = Effect.map(earlier(account), Option.isNone);
          if (!(yield* isGone)) yield* once(run("delete-domain", { domain }), isGone);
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
          if (used === null) return yield* unsupported("Virtualmin tells what a server uses only where it has quotas.");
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
  }),
);
