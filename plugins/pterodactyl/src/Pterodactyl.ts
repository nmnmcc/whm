/**
 * Game servers of Pterodactyl, 1.x and 2.0, through its Application API, and
 * through its Client API for power and for what a server uses. On 2.0 the
 * Client API key of a root administrator opens both. On 1.x an Application API
 * key opens only the first, so power and usage are refused there.
 *
 * All servers of a customer share a user, who is the one of the servers that
 * they have already, or has their address if that is known to be theirs. Users
 * are never deleted, as nothing tells whether wsctl made one. A server has the
 * ID of its service as its external ID, which Pterodactyl keeps unique, so it
 * is found by that, and one made by an earlier attempt is found too.
 */
import { Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Record, Redacted, Schema, String, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

const Whole = Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));
const Count = Setting.Number.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

const Settings = Schema.Struct({
  eggId: Whole,
  dockerImage: Setting.Line,
  startup: Setting.Line,
  /** The variables of the egg, as a JSON object. */
  environment: Setting.OptionalLine,
  /** Where a node is chosen for each server. */
  locationId: Whole,
  memoryMegabytes: Whole,
  /** -1 is no limit, 0 no swap. */
  swapMegabytes: Setting.Number.check(Schema.isBetween({ minimum: -1, maximum: 1_000_000_000 })),
  /** 0 is no limit, as for the processor. */
  diskMegabytes: Count,
  /** 100 for each core. */
  cpuPercent: Count,
  io: Setting.Number.check(Schema.isBetween({ minimum: 10, maximum: 1000 })),
  databases: Count,
  /** Ports besides the first one. */
  allocations: Count,
  backups: Count,
});

const usualPort = 443;

const User = Schema.Struct({
  id: Schema.Int,
  email: Schema.String,
  username: Schema.String,
  first_name: Schema.String,
  last_name: Schema.String,
});
type User = typeof User.Type;

const OneUser = Schema.Struct({ attributes: User });
const Users = Schema.Struct({ data: Schema.Array(OneUser) });

const Machine = Schema.Struct({
  id: Schema.Int,
  /** The short ID, by which the Client API knows a server. */
  identifier: Schema.String,
  suspended: Schema.Boolean,
  user: Schema.Int,
  /** The first allocation, which every change of the limits names again. */
  allocation: Schema.Int,
  /** In megabytes, 0 for no limit. */
  limits: Schema.Struct({ disk: Schema.Finite }),
});
type Machine = typeof Machine.Type;

const One = Schema.Struct({ attributes: Machine });

/** In bytes. */
const Stats = Schema.Struct({ attributes: Schema.Struct({ resources: Schema.Struct({ disk_bytes: Schema.Finite }) }) });

const Mistake = Schema.Struct({ errors: Schema.Array(Schema.Struct({ detail: Schema.String })) });

const Environment = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Finite, Schema.Boolean, Schema.Null])),
);

type Settings = typeof Settings.Type;

const Choices = Schema.toCodecStringTree(Settings.mapFields(Struct.map(Schema.optionalKey)));

/** What the customer chose, and what the product says about the rest. */
const settingsFor = ({ options }: Panel.Account, settings: Settings): Effect.Effect<Settings, Failure.ModuleError> =>
  Schema.decodeEffect(Choices)(Record.filter(options, String.isNonEmpty)).pipe(
    Effect.catchTag("SchemaError", (error) =>
      Failure.refused(`The options of the service do not fit: ${error.message}`),
    ),
    Effect.map((choices) => ({ ...settings, ...choices })),
  );

const environmentOf = ({ environment }: Settings) =>
  String.isEmpty(environment)
    ? Effect.succeed({})
    : Schema.decodeEffect(Environment)(environment).pipe(
        Effect.catchTag("SchemaError", () => Failure.refused("The variables of the product are not a JSON object.")),
      );

/** What a server may use, as Pterodactyl names it both when it makes a server and when it changes one. */
const buildOf = (settings: Settings) => ({
  limits: {
    memory: settings.memoryMegabytes,
    swap: settings.swapMegabytes,
    disk: settings.diskMegabytes,
    io: settings.io,
    cpu: settings.cpuPercent,
  },
  feature_limits: { databases: settings.databases, allocations: settings.allocations, backups: settings.backups },
});

const { bodyJsonUnsafe, delete: del, get, patch, post } = HttpClientRequest;

const application = (path: string) => `/api/application${path}`;
const client = (path: string) => `/api/client${path}`;

const connect = (http: Http.Http["Service"], server: Panel.Server) => {
  const { base, client: httpClient } = Panel.endpoint(http, server, usualPort);

  /** Sends a request, and gives back an answer of success or of something that is not there. */
  const send = Effect.fn("Pterodactyl.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer: Http.Answer = yield* Http.exchange(
      httpClient,
      request.pipe(
        HttpClientRequest.prependUrl(base),
        HttpClientRequest.bearerToken(server.secret),
        HttpClientRequest.acceptJson,
      ),
    );
    if (Http.isSuccess(answer) || answer.status === 404) return answer;
    const failure = yield* Effect.option(Http.json(Mistake)(answer));
    const detail = Option.match(failure, {
      onNone: () => `Pterodactyl answered with status ${answer.status}.`,
      onSome: ({ errors }) => Array.join(Array.map(errors, Struct.get("detail")), " "),
    });
    // 409 is a server that is being moved, 504 a node that did not answer.
    const isPassing = answer.status === 409 || answer.status === 429 || answer.status >= 500;
    return yield* isPassing ? Failure.unreachable(detail) : Failure.refused(detail);
  });

  const ask = <A>(request: HttpClientRequest.HttpClientRequest, data: Schema.Codec<A, unknown>) =>
    Effect.flatMap(send(request), (answer) =>
      answer.status === 404
        ? Failure.refused("Pterodactyl does not know what was asked for.")
        : Http.json(data)(answer),
    );

  /** Has Pterodactyl do something that it answers without a body. */
  const order = (request: HttpClientRequest.HttpClientRequest) =>
    Effect.flatMap(send(request), (answer) =>
      answer.status === 404 ? Failure.refused("Pterodactyl does not know what was asked for.") : Effect.void,
    );

  /** The server of a service, if it exists. */
  const find = Effect.fn("Pterodactyl.find")(function* ({ id }: Panel.Held) {
    const answer = yield* send(get(application(`/servers/external/${id}`)));
    return answer.status === 404 ? Option.none<Machine>() : Option.some((yield* Http.json(One)(answer)).attributes);
  });

  const existing = (account: Panel.Held) =>
    Effect.flatMap(
      find(account),
      Option.match({ onNone: () => Failure.refused("The server does not exist any more."), onSome: Effect.succeed }),
    );

  const lookUp = Effect.fn("Pterodactyl.lookUp")(function* (id: number | string) {
    const answer = yield* send(get(application(`/users/${id}`)));
    return answer.status === 404 ? Option.none<User>() : Option.some((yield* Http.json(OneUser)(answer)).attributes);
  });

  const userNumbered = (id: number) =>
    Effect.flatMap(
      lookUp(id),
      Option.match({ onNone: () => Failure.refused("The user does not exist any more."), onSome: Effect.succeed }),
    );

  const userWith = (email: string) =>
    Effect.map(ask(get(application("/users"), { urlParams: { "filter[email]": email } }), Users), ({ data }) =>
      Array.findFirst(data, ({ attributes }) => String.toLowerCase(attributes.email) === String.toLowerCase(email)),
    ).pipe(Effect.map(Option.map(Struct.get("attributes"))));

  /** The user of a customer, who is made with their first server. */
  const userOf = Effect.fn("Pterodactyl.userOf")(function* (account: Panel.Account) {
    const { owner, password, username } = account;
    // Pterodactyl wants a name in two parts. A person with one name has it in both.
    const { familyName, givenName } = Domain.namesOf(owner.name, owner.country ?? "");
    return yield* Panel.personFor(account, {
      named: userWith(owner.email),
      known: ({ userId }) => (userId === undefined ? Effect.succeedNone : lookUp(userId)),
      add: Effect.map(
        ask(
          post(application("/users")).pipe(
            bodyJsonUnsafe({
              email: owner.email,
              username,
              first_name: givenName,
              last_name: String.isEmpty(familyName) ? givenName : familyName,
              password: Redacted.value(password),
            }),
          ),
          OneUser,
        ),
        Struct.get("attributes"),
      ),
    });
  });

  /** Sends a signal to a server through the Client API. */
  const power = (signal: "restart" | "start" | "stop") => (account: Panel.Account) =>
    Effect.flatMap(existing(account), ({ identifier }) =>
      order(post(client(`/servers/${identifier}/power`)).pipe(bodyJsonUnsafe({ signal }))),
    );

  return { ask, existing, find, order, power, userNumbered, userOf };
};

const megabytes = (bytes: number): number => Math.round(bytes / 1024 ** 2);

export const pterodactyl = Panel.make({
  settings: Settings,
  access: ["key"],
  usernameLength: 191,
  oneUser: true,
  options: [
    "eggId",
    "dockerImage",
    "startup",
    "locationId",
    "memoryMegabytes",
    "swapMegabytes",
    "diskMegabytes",
    "cpuPercent",
    "io",
    "databases",
    "allocations",
    "backups",
  ],
  actions: ["start", "shutdown", "reboot", "reinstall"],
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) => Effect.asVoid(connect(http, server).ask(get(application("/locations")), Schema.Unknown)),
    open: (server, settings) => {
      const { ask, existing, find, order, power, userNumbered, userOf } = connect(http, server);

      return {
        earlier: (account) =>
          Effect.map(
            find(account),
            Option.map(({ user }) => ({ username: account.username, data: { userId: `${user}` } })),
          ),
        create: Effect.fn("Pterodactyl.create")(function* (account) {
          const wanted = yield* settingsFor(account, settings);
          const environment = yield* environmentOf(wanted);
          const made = yield* find(account);
          if (Option.isSome(made)) {
            const { id, username } = yield* userNumbered(made.value.user);
            return { username, data: { userId: `${id}` } };
          }
          const user: User = yield* userOf(account);
          yield* Panel.once(
            ask(
              post(application("/servers")).pipe(
                bodyJsonUnsafe({
                  external_id: account.id,
                  name: account.domain ?? account.username,
                  user: user.id,
                  egg: wanted.eggId,
                  docker_image: wanted.dockerImage,
                  startup: wanted.startup,
                  environment,
                  ...buildOf(wanted),
                  deploy: { locations: [wanted.locationId], dedicated_ip: false, port_range: [] },
                  start_on_completion: true,
                }),
              ),
              One,
            ),
            Effect.map(find(account), Option.isSome),
          );
          return { username: user.username, data: { userId: `${user.id}` } };
        }),
        // There is no place for the reason.
        suspend: Effect.fn("Pterodactyl.suspend")(function* (account) {
          const { id, suspended } = yield* existing(account);
          if (!suspended) yield* order(post(application(`/servers/${id}/suspend`)));
        }),
        unsuspend: Effect.fn("Pterodactyl.unsuspend")(function* (account) {
          const { id, suspended } = yield* existing(account);
          if (suspended) yield* order(post(application(`/servers/${id}/unsuspend`)));
        }),
        terminate: (account) =>
          Effect.flatMap(
            find(account),
            Option.match({
              onNone: () => Effect.void,
              onSome: ({ id }) =>
                Panel.once(order(del(application(`/servers/${id}`))), Effect.map(find(account), Option.isNone)),
            }),
          ),
        // The egg, its image and its startup command stay those that the server was made with.
        change: Effect.fn("Pterodactyl.change")(function* (account) {
          const wanted = yield* settingsFor(account, settings);
          const { allocation, id } = yield* existing(account);
          yield* order(
            patch(application(`/servers/${id}/build`)).pipe(bodyJsonUnsafe({ allocation, ...buildOf(wanted) })),
          );
        }),
        /** Changes the password of the user, whom all servers of the customer share. */
        setPassword: Effect.fn("Pterodactyl.setPassword")(function* (account) {
          const machine = yield* existing(account);
          const { email, first_name, id, last_name, username } = yield* userNumbered(machine.user);
          yield* order(
            patch(application(`/users/${id}`)).pipe(
              bodyJsonUnsafe({ email, username, first_name, last_name, password: Redacted.value(account.password) }),
            ),
          );
        }),
        usage: Effect.fn("Pterodactyl.usage")(function* (account) {
          const { identifier, limits } = yield* existing(account);
          const { attributes } = yield* ask(get(client(`/servers/${identifier}/resources`)), Stats);
          return {
            diskMegabytes: megabytes(attributes.resources.disk_bytes),
            diskLimit: limits.disk === 0 ? null : limits.disk,
            // Pterodactyl does not say for which time it counts traffic.
            trafficMegabytes: null,
            trafficLimit: null,
          };
        }),
        act: {
          start: power("start"),
          shutdown: power("stop"),
          reboot: power("restart"),
          /** What a reinstallation keeps of the files of a server is not documented. */
          reinstall: Effect.fn("Pterodactyl.reinstall")(function* (account) {
            const { id } = yield* existing(account);
            yield* order(post(application(`/servers/${id}/reinstall`)));
          }),
        },
      };
    },
  })),
});
