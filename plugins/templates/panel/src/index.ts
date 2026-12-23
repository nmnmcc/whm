/**
 * Hosting accounts at the panel Acme. The API that this speaks to is made up:
 * change it to that of the panel, and the answers in the test as well.
 */
import { Domain, Failure, Http, Panel, Plugin, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Option, Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import { name, texts } from "./texts.ts";

const usualPort = 8443;

const Site = Schema.Struct({
  username: Schema.String,
  domain: Schema.NullOr(Domain.HostName),
  /** What wsctl gave Acme to keep with the account: the service that it is for. */
  reference: Schema.String,
  usedMegabytes: Schema.Finite,
  /** Nothing if there is no limit. */
  diskMegabytes: Schema.NullOr(Schema.Finite),
});

/** What wsctl keeps of an account and gives back with every later call. `data` has room for the IDs of the panel. */
const madeOf = ({ username }: Panel.Account): Panel.Created => ({ username, data: {} });

const connect = (http: Http.Http["Service"], server: Panel.Server) => {
  const { base, client } = Panel.endpoint(http, server, usualPort);

  /** An account as Acme answers with it, or nothing if there is none. */
  const find = Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer = yield* Http.exchange(client, HttpClientRequest.bearerToken(request, server.secret));
    if (answer.status === 404) return Option.none();
    // wsctl tries again by itself what could not be reached. What is refused waits for the staff.
    if (answer.status >= 500) return yield* Failure.unreachable(answer.text);
    if (!Http.isSuccess(answer)) return yield* Failure.refused(answer.text);
    return Option.some(yield* Http.json(Site)(answer));
  });
  const ask = (request: HttpClientRequest.HttpClientRequest) =>
    Effect.flatMap(
      find(request),
      Option.match({ onNone: () => Failure.refused("Acme has no such account."), onSome: Effect.succeed }),
    );

  // A name is of lower-case letters and digits, so it can stand in an address.
  const addressOf = ({ username }: Panel.Held): string => `${base}/v1/accounts/${username}`;
  return {
    base,
    ask,
    find: (account: Panel.Held) => find(HttpClientRequest.get(addressOf(account))),
    remove: (account: Panel.Held) => find(HttpClientRequest.delete(addressOf(account))),
    set: (account: Panel.Held, values: Readonly<Record<string, Schema.Json>>) =>
      Effect.asVoid(ask(HttpClientRequest.patch(addressOf(account)).pipe(HttpClientRequest.bodyJsonUnsafe(values)))),
  };
};

export const panel = Panel.make({
  settings: Schema.Struct({ plan: Setting.Line }),
  access: ["key"],
  usernameLength: 16,
  plan: "plan",
  options: ["plan", "disk"],
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) => {
      const { ask, base } = connect(http, server);
      return Effect.asVoid(ask(HttpClientRequest.get(`${base}/v1/accounts/admin`)));
    },
    open: (server, { plan }) => {
      const { ask, base, find, remove, set } = connect(http, server);

      /** The account of this very service. One of the same name may be somebody else's. */
      const own = (account: Panel.Account) =>
        Effect.map(
          find(account),
          Option.filter(({ reference }) => reference === account.id),
        );
      /** What the customer chose goes before what the product says. */
      const limits = Effect.fnUntraced(function* ({ options }: Panel.Account) {
        const { disk } = yield* Panel.limitsOf(options);
        return { plan: options["plan"] || plan, ...(disk !== undefined && { diskMegabytes: disk }) };
      });

      return {
        create: Effect.fnUntraced(function* (account) {
          const { domain, id, owner, password, username } = account;
          const site = { username, domain, reference: id, email: owner.email, password: Redacted.value(password) };
          const request = HttpClientRequest.post(`${base}/v1/accounts`).pipe(
            HttpClientRequest.bodyJsonUnsafe({ ...site, ...(yield* limits(account)) }),
          );
          // If the answer to an earlier attempt got lost, Acme refuses this one, and the account is there.
          yield* Panel.once(ask(request), Effect.map(own(account), Option.isSome));
          return madeOf(account);
        }),
        earlier: (account) => Effect.map(own(account), Option.as(madeOf(account))),
        suspend: (account) => set(account, { suspended: true }),
        unsuspend: (account) => set(account, { suspended: false }),
        // One that is gone already is deleted.
        terminate: (account) => Effect.asVoid(remove(account)),
        change: (account) => Effect.flatMap(limits(account), (values) => set(account, values)),
        setPassword: (account) => set(account, { password: Redacted.value(account.password) }),
        usage: (account) =>
          Effect.map(
            ask(HttpClientRequest.get(`${base}/v1/accounts/${account.username}`)),
            ({ diskMegabytes, usedMegabytes }) => ({
              diskMegabytes: usedMegabytes,
              diskLimit: diskMegabytes,
              trafficMegabytes: null,
              trafficLimit: null,
            }),
          ),
      };
    },
  })),
});

export default Plugin.make({ name, texts, provides: { panels: { [name]: panel } } });
