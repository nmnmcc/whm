/**
 * A server of cPanel as wsctl meets it: the API of WHM, with a certificate that it signed itself. It keeps its accounts
 * and mailboxes as long as it runs.
 */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- WHM speaks TLS, which Effect does not serve.
import { createServer } from "node:https";

import { NodeHttpServer } from "@effect/platform-node";
import { Array, Context, Effect, HashMap, Layer, Option, Ref, String } from "effect";
import { HttpServer, HttpServerRequest, HttpServerResponse, UrlParams } from "effect/http";

import { refused } from "#server/modules/ModuleError";

import { selfSigned } from "./tls.ts";

interface Kept {
  readonly domain: string;
  readonly email: string;
  readonly suspended: boolean;
  readonly mailboxes: ReadonlyArray<string>;
}

/** The accounts that somebody has made there by hand. */
const byHand: HashMap.HashMap<string, Kept> = HashMap.make([
  "toechter",
  { domain: "toechter.example", email: "lena@example.com", suspended: false, mailboxes: ["info@toechter.example"] },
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

/** What a function of cPanel's own API answers through WHM. */
const uapi = (data: unknown) => ({ uapi: { status: 1, errors: null, data } });

/** What each function of WHM does, and the data that it answers with. All others only say that they did it. */
const answering = (accounts: Ref.Ref<HashMap.HashMap<string, Kept>>, url: string) => {
  const change = (user: string, how: (kept: Kept) => Kept) => Ref.update(accounts, HashMap.modify(user, how));
  return Effect.fnUntraced(function* (name: string, said: (key: string) => string) {
    const user = said("user") || said("username");
    const known = HashMap.get(yield* Ref.get(accounts), user);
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
        return { pkg: packages };
      case "createacct": {
        if (Option.isSome(known)) return yield* refused(`This system already has an account named “${user}”.`);
        if (!Array.some(packages, (each) => each.name === said("plan"))) {
          return yield* refused(`The package “${said("plan")}” does not exist.`);
        }
        const kept: Kept = { domain: said("domain"), email: said("contactemail"), suspended: false, mailboxes: [] };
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
      case "list_integration_links":
        return { links: [] };
      case "uapi_cpanel": {
        const owner = said("cpanel.user");
        if (said("cpanel.function") === "add_pop") {
          const address = `${said("email")}@${said("domain")}`;
          yield* change(owner, (kept) => ({ ...kept, mailboxes: [...kept.mailboxes, address] }));
          return uapi(null);
        }
        const mailboxes = Option.match(HashMap.get(yield* Ref.get(accounts), owner), {
          onNone: () => [],
          onSome: (kept) => kept.mailboxes,
        });
        return uapi(
          Array.map(mailboxes, (email) => ({
            email,
            _diskused: 40 * 2 ** 20,
            _diskquota: 2 ** 30,
            suspended_login: 0,
            suspended_incoming: 0,
          })),
        );
      }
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
