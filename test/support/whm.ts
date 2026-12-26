/**
 * A server of cPanel as wsctl meets it: the API of WHM, with a certificate that it signed itself. It keeps its accounts
 * and mailboxes as long as it runs.
 */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- WHM speaks TLS, which Effect does not serve.
import { createServer } from "node:https";

import { NodeHttpServer } from "@effect/platform-node";
import { Array, Context, DateTime, Effect, HashMap, Layer, Option, Ref, String } from "effect";
import { HttpServer, HttpServerRequest, HttpServerResponse, UrlParams } from "effect/http";

import { refused } from "#server/modules/ModuleError";

import { selfSigned } from "./tls.ts";

interface Kept {
  readonly domain: string;
  readonly email: string;
  readonly suspended: boolean;
  readonly mailboxes: ReadonlyArray<string>;
  readonly forwards: ReadonlyArray<{ readonly dest: string; readonly forward: string }>;
  /** What becomes of mail to other addresses, in cPanel's own words. */
  readonly unmatched: string;
  /** The day that the account went back to last, and when that was, in seconds since 1970. */
  readonly restored: { readonly day: string; readonly finished: number } | null;
}

/** What cPanel makes with an account. */
const fresh = { mailboxes: [], forwards: [], unmatched: '":fail: No Such User Here"', restored: null };

/** The accounts that somebody has made there by hand. */
const byHand: HashMap.HashMap<string, Kept> = HashMap.make([
  "toechter",
  {
    ...fresh,
    domain: "toechter.example",
    email: "lena@example.com",
    suspended: false,
    mailboxes: ["info@toechter.example"],
  },
]);

const listed = (user: string, { domain, email, suspended }: Kept) => ({
  user,
  domain,
  email,
  plan: "starter",
  ip: "203.0.113.10",
  suspended: suspended ? 1 : 0,
  unix_startdate: 1_700_000_000,
  owner: "root",
});

/** The packages that the operator has set up there, as WHM writes them. */
const packages = [
  { name: "starter", QUOTA: "10240", BWLIMIT: "102400", MAXADDON: "0", MAXPOP: "10", MAXSQL: "5" },
  { name: "business", QUOTA: "51200", BWLIMIT: "unlimited", MAXADDON: "4", MAXPOP: "50", MAXSQL: "20" },
  { name: "agency", QUOTA: "unlimited", BWLIMIT: "unlimited", MAXADDON: "unlimited", MAXPOP: "unlimited", MAXSQL: 0 },
  { name: "shop", QUOTA: "51200", BWLIMIT: "unlimited", MAXADDON: "0", MAXPOP: "50", MAXSQL: "20" },
  { name: "trial", QUOTA: "1024", BWLIMIT: "10240", MAXADDON: "0", MAXPOP: "1", MAXSQL: "1" },
  { name: "vps-s", QUOTA: "20480", BWLIMIT: "unlimited", MAXADDON: "0", MAXPOP: "0", MAXSQL: "0" },
];

/** One that is deleted there right after wsctl has asked which there are. */
const deleted = { name: "summer", QUOTA: "2048", BWLIMIT: "20480", MAXADDON: "0", MAXPOP: "2", MAXSQL: "1" };

/** What a function of cPanel's own API answers through WHM. */
const uapi = (data: unknown) => ({ uapi: { status: 1, errors: null, data } });

/** What each function of WHM does, and the data that it answers with. All others only say that they did it. */
const answering = (accounts: Ref.Ref<HashMap.HashMap<string, Kept>>, url: string) => {
  const change = (user: string, how: (kept: Kept) => Kept) => Ref.update(accounts, HashMap.modify(user, how));
  /** What cPanel's own API does with the mail of an account. */
  const mailing = Effect.fnUntraced(function* (owner: string, name: string, said: (key: string) => string) {
    const kept = Option.getOrElse(HashMap.get(yield* Ref.get(accounts), owner), () => fresh);
    const address = `${said("email")}@${said("domain")}`;
    switch (name) {
      case "list_pops_with_disk":
        return uapi(
          Array.map(kept.mailboxes, (email) => ({
            email,
            _diskused: 40 * 2 ** 20,
            _diskquota: 2 ** 30,
            suspended_login: 0,
            suspended_incoming: 0,
          })),
        );
      case "list_forwarders":
        return uapi(kept.forwards);
      case "list_default_address":
        return uapi("domain" in kept ? [{ domain: kept.domain, defaultaddress: kept.unmatched }] : []);
      case "add_pop":
        yield* change(owner, (now) => ({ ...now, mailboxes: [...now.mailboxes, address] }));
        return uapi(null);
      case "delete_pop":
        yield* change(owner, (now) => ({ ...now, mailboxes: Array.filter(now.mailboxes, (one) => one !== address) }));
        return uapi(null);
      case "add_forwarder":
        yield* change(owner, (now) => ({
          ...now,
          forwards: [...now.forwards, { dest: address, forward: said("fwdemail") }],
        }));
        return uapi(null);
      case "delete_forwarder":
        yield* change(owner, (now) => ({
          ...now,
          forwards: Array.filter(
            now.forwards,
            ({ dest, forward }) => dest !== said("address") || forward !== said("forwarder"),
          ),
        }));
        return uapi(null);
      case "set_default_address": {
        const unmatched = { fail: `":fail: ${said("failmsgs")}"`, blackhole: ":blackhole:" };
        const way = said("fwdopt");
        yield* change(owner, (now) => ({
          ...now,
          unmatched: way === "fail" || way === "blackhole" ? unmatched[way] : said("fwdemail"),
        }));
        return uapi(null);
      }
      default:
        return uapi(null);
    }
  });
  return Effect.fnUntraced(function* (name: string, said: (key: string) => string) {
    const user = said("user") || said("username");
    const known = HashMap.get(yield* Ref.get(accounts), user);
    const now = yield* DateTime.now;
    switch (name) {
      case "version":
        return { version: "11.130.0" };
      case "create_user_session":
        return { url: `${url}/cpsess/${said("service")}/${user}` };
      case "listaccts": {
        const all = Array.map(HashMap.toEntries(yield* Ref.get(accounts)), ([each, kept]) => listed(each, kept));
        const search = said("search");
        return { acct: Array.filter(all, (each) => search === "" || each.user === search) };
      }
      case "get_nameserver_config":
        return { nameservers: ["ns1.example.net", "ns2.example.net"] };
      case "listpkgs":
        return { pkg: [...packages, deleted] };
      case "createacct": {
        if (Option.isSome(known)) return yield* refused(`This system already has an account named “${user}”.`);
        if (!Array.some(packages, (each) => each.name === said("plan"))) {
          return yield* refused(`The package “${said("plan")}” does not exist.`);
        }
        const kept: Kept = { ...fresh, domain: said("domain"), email: said("contactemail"), suspended: false };
        return yield* Effect.as(Ref.update(accounts, HashMap.set(user, kept)), {});
      }
      case "removeacct":
        return yield* Effect.as(Ref.update(accounts, HashMap.remove(user)), {});
      case "suspendacct":
        return yield* Effect.as(
          change(user, (kept) => ({ ...kept, suspended: true })),
          {},
        );
      case "unsuspendacct":
        return yield* Effect.as(
          change(user, (kept) => ({ ...kept, suspended: false })),
          {},
        );
      case "accountsummary":
        return { acct: Option.isSome(known) ? [{ diskused: "412M", disklimit: "10240M" }] : [] };
      // It makes a backup of each account every night, and keeps five of them.
      case "backup_set_list": {
        const days = Array.makeBy(5, (index) => DateTime.formatIsoDateUtc(DateTime.subtract(now, { days: 5 - index })));
        return {
          backup_set: Array.map(Array.fromIterable(HashMap.keys(yield* Ref.get(accounts))), (each) => ({
            user: each,
            backup_date: days,
          })),
        };
      }
      // Going back to one takes it no time.
      case "restore_queue_add_task": {
        const restored = { day: said("restore_point"), finished: Math.ceil(DateTime.toEpochMillis(now) / 1000) };
        return yield* Effect.as(
          change(user, (kept) => ({ ...kept, restored })),
          {},
        );
      }
      case "restore_queue_state":
        return { active: [], completed: [], is_active: 0, pending: [] };
      case "restore_queue_list_completed":
        return {
          restore_job: Array.flatMap(HashMap.toEntries(yield* Ref.get(accounts)), ([each, { restored }]) =>
            restored === null
              ? []
              : [
                  {
                    restore_job: { user: each, restore_point: `${restored.day}T00:00:00.000Z` },
                    status_info: { finished: `${restored.finished}`, result: 1 },
                  },
                ],
          ),
        };
      case "list_integration_links":
        return { links: [] };
      case "uapi_cpanel":
        return yield* mailing(said("cpanel.user"), said("cpanel.function"), said);
      default:
        return {};
    }
  });
};

/** Where it answers. */
export class Whm extends Context.Service<Whm, { readonly hostname: string; readonly port: number }>()(
  "wsctl/test/Whm",
) {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { address } = yield* HttpServer.HttpServer;
      if (!("port" in address)) return yield* Effect.die("It listens on no port.");
      const hostname = "127.0.0.1";
      const answer = answering(yield* Ref.make(byHand), `https://${hostname}:${address.port}`);
      yield* HttpServer.serveEffect(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          // Whoever is signed in sees a page.
          if (request.method === "GET") return HttpServerResponse.html("<!doctype html><title>cPanel</title>cPanel");
          const parameters = yield* request.urlParamsBody;
          const [path] = String.split("?")(request.url);
          const answered = yield* answer(String.replace("/json-api/", "")(path), (key) =>
            Option.getOrElse(UrlParams.getFirst(parameters, key), () => ""),
          ).pipe(
            Effect.match({
              onSuccess: (data) => ({ metadata: { result: 1, reason: "OK" }, data }),
              onFailure: ({ detail }) => ({ metadata: { result: 0, reason: detail } }),
            }),
          );
          return HttpServerResponse.jsonUnsafe(answered);
        }),
      );
      return { hostname, port: address.port };
    }),
  ).pipe(
    Layer.provide(NodeHttpServer.layer(() => createServer(selfSigned("localhost")), { port: 0, host: "127.0.0.1" })),
  );
}
