/**
 * Virtual servers of SolusVM 2, through its API with the token of a user who
 * may manage all servers. Machines are made in a project of that user, which
 * the product names, so customers have no user in SolusVM.
 *
 * Every machine has the ID of its service in its description, which it gets
 * as it is made. So a machine that an earlier attempt made is found in the
 * project, and nothing is done to one that does not have it.
 *
 * SolusVM documents its failures by their status alone, and does its work in
 * tasks after it has answered. They are not waited for, as the states of a
 * task are not documented.
 *
 * SolusVM chooses a new password of root itself, which wsctl keeps as the
 * password of the service.
 */
import { Array, Effect, Option, Record, Redacted, Schema, String, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

import type { ServiceId } from "#domain/Ids";
import { panels, type PanelSettings } from "#domain/Modules";

import { type Answer, exchange, Http, isSuccess, json } from "../Http.ts";
import { type ModuleError, refused, unreachable } from "../ModuleError.ts";
import { type Account, define, type Held, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";
import { once } from "./Once.ts";

const usualPort = 443;

/** What tells machines apart, which is all that a list or a new machine needs to have. */
const Named = Schema.Struct({
  id: Schema.Int,
  description: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

/** A machine as SolusVM describes it. What it uses may be missing while it is being made. */
const Machine = Schema.Struct({
  ...Named.fields,
  real_status: Schema.String,
  is_suspended: Schema.Boolean,
  plan: Schema.Struct({ id: Schema.Int }),
  /** In gibibytes. */
  specifications: Schema.optionalKey(Schema.Struct({ disk: Schema.Finite })),
  /** In bytes. */
  usage: Schema.optionalKey(
    Schema.Struct({
      network: Schema.Struct({ incoming: Schema.Finite, outgoing: Schema.Finite }),
      disk: Schema.Struct({ actual_size: Schema.Finite }),
    }),
  ),
});
type Machine = typeof Machine.Type;

const One = Schema.Struct({ data: Machine });
const Reset = Schema.Struct({ data: Schema.Struct({ password: Schema.RedactedFromValue(Schema.String) }) });
const Made = Schema.Struct({ data: Named });
const Several = Schema.Struct({ data: Schema.Array(Named) });

/** What wsctl keeps of a machine. */
const Kept = Schema.Struct({ id: Schema.FiniteFromString.check(Schema.isInt()) });

type Settings = PanelSettings<"solusvm2">;

const Choices = Schema.toCodecStringTree(panels.solusvm2.settings.mapFields(Struct.map(Schema.optionalKey)));

/** What the customer chose, and what the product says about the rest. */
const settingsFor = ({ options }: Account, settings: Settings): Effect.Effect<Settings, ModuleError> =>
  Schema.decodeEffect(Choices)(Record.filter(options, String.isNonEmpty)).pipe(
    Effect.catchTag("SchemaError", (error) => refused(`The options of the service do not fit: ${error.message}`)),
    Effect.map((choices) => ({ ...settings, ...choices })),
  );

const markOf = (service: ServiceId): string => `wsctl-${service}`;

const megabytes = (bytes: number): number => Math.round(bytes / 1024 ** 2);

const { bodyJsonUnsafe, delete: del, get, post } = HttpClientRequest;

/** A request of a gentle stop or restart, which the system of the machine is asked to do. */
const gently = bodyJsonUnsafe({ force: false });

const connect = (http: Http["Service"], server: Server) => {
  const { base, client } = endpoint(http, server, usualPort);

  /** Sends a request, and gives back an answer of success or of something that is not there. */
  const send = Effect.fn("SolusVm2.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer: Answer = yield* exchange(
      client,
      request.pipe(
        HttpClientRequest.prependUrl(`${base}/api/v1`),
        HttpClientRequest.bearerToken(server.secret),
        HttpClientRequest.acceptJson,
      ),
    );
    if (isSuccess(answer) || answer.status === 404) return answer;
    if (answer.status === 401) return yield* refused("SolusVM does not accept the token.");
    if (answer.status === 403) return yield* refused("The token may not do this.");
    if (answer.status === 429 || answer.status >= 500) {
      return yield* unreachable(`SolusVM answered with status ${answer.status}.`);
    }
    return yield* refused(`SolusVM refused the request with status ${answer.status}.`);
  });

  const ask = <A>(request: HttpClientRequest.HttpClientRequest, data: Schema.Codec<A, unknown>) =>
    Effect.flatMap(send(request), (answer) =>
      answer.status === 404 ? refused("SolusVM does not know what was asked for.") : json(data)(answer),
    );

  /** The machine of a service, if it still exists. */
  const find = Effect.fn("SolusVm2.find")(function* ({ data, id }: Held) {
    const { id: machine } = yield* Schema.decodeUnknownEffect(Kept)(data).pipe(
      Effect.catchTag("SchemaError", () => refused("It is not known which machine the service has.")),
    );
    const answer = yield* send(get(`/servers/${machine}`));
    if (answer.status === 404) return Option.none<Machine>();
    const { data: found } = yield* json(One)(answer);
    return found.description === markOf(id)
      ? Option.some(found)
      : yield* refused(
          `The machine ${machine} does not have ${markOf(id)} as its description. It may belong to someone else.`,
        );
  });

  const existing = (account: Held) =>
    Effect.flatMap(
      find(account),
      Option.match({ onNone: () => refused("The machine does not exist any more."), onSome: Effect.succeed }),
    );

  /** The machine that an earlier attempt has made for a service. */
  const findMade = (service: ServiceId, { projectId }: Settings) =>
    Effect.map(ask(get(`/projects/${projectId}/servers`), Several), ({ data }) =>
      Array.findFirst(data, ({ description }) => description === markOf(service)),
    );

  /** Asks SolusVM to do something, which it confirms with a task or with what it did. */
  const order = (request: HttpClientRequest.HttpClientRequest) => Effect.asVoid(ask(request, Schema.Unknown));

  return { ask, existing, find, findMade, order, send };
};

const isRunning = ({ real_status }: Machine): boolean => real_status === "started";

const on = ({ id }: Machine, action: string) => post(`/servers/${id}/${action}`);

export const solusvm2: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("solusvm2", {
    // Customers have no user there.
    usernameLength: 32,
    test: (server) => Effect.asVoid(connect(http, server).send(get("/auth"))),
    open: (server, settings) => {
      const { ask, existing, find, findMade, order } = connect(http, server);

      return {
        earlier: Effect.fn("SolusVm2.earlier")(function* (account) {
          const made = yield* findMade(account.id, yield* settingsFor(account, settings));
          return Option.map(made, ({ id }) => ({ username: "root", data: { id: `${id}` } }));
        }),
        create: Effect.fn("SolusVm2.create")(function* (account) {
          const wanted = yield* settingsFor(account, settings);
          const made = yield* findMade(account.id, wanted);
          const id = Option.isSome(made)
            ? made.value.id
            : (yield* ask(
                post("/servers").pipe(
                  bodyJsonUnsafe({
                    name: account.domain ?? account.username,
                    description: markOf(account.id),
                    password: Redacted.value(account.password),
                    project: wanted.projectId,
                    plan: wanted.planId,
                    location: wanted.locationId,
                    os: wanted.osId,
                  }),
                ),
                Made,
              )).data.id;
          return { username: "root", data: { id: `${id}` } };
        }),
        // There is no place for the reason.
        suspend: Effect.fn("SolusVm2.suspend")(function* (account) {
          const machine = yield* existing(account);
          if (!machine.is_suspended) yield* order(on(machine, "suspend"));
        }),
        unsuspend: Effect.fn("SolusVm2.unsuspend")(function* (account) {
          const machine = yield* existing(account);
          if (machine.is_suspended) yield* order(on(machine, "resume"));
        }),
        terminate: (account) =>
          Effect.flatMap(
            find(account),
            Option.match({
              onNone: () => Effect.void,
              onSome: (machine) => once(order(del(`/servers/${machine.id}`)), Effect.map(find(account), Option.isNone)),
            }),
          ),
        // The disk grows with the plan. SolusVM refuses to make it smaller.
        change: Effect.fn("SolusVm2.change")(function* (account) {
          const { planId } = yield* settingsFor(account, settings);
          const machine = yield* existing(account);
          if (machine.plan.id === planId) return;
          yield* order(on(machine, "resize").pipe(bodyJsonUnsafe({ plan_id: planId, preserve_disk: false })));
        }),
        newPassword: Effect.fn("SolusVm2.newPassword")(function* (account) {
          const machine = yield* existing(account);
          const { data } = yield* ask(
            on(machine, "reset_password").pipe(bodyJsonUnsafe({ send_password_to_current_user: false })),
            Reset,
          );
          return data.password;
        }),
        usage: Effect.fn("SolusVm2.usage")(function* (account) {
          const { specifications, usage } = yield* existing(account);
          if (specifications === undefined || usage === undefined) {
            return yield* unreachable("SolusVM does not tell yet what the machine uses.");
          }
          return {
            diskMegabytes: megabytes(usage.disk.actual_size),
            diskLimit: specifications.disk * 1024,
            trafficMegabytes: megabytes(usage.network.incoming + usage.network.outgoing),
            // SolusVM does not document the units of its limits.
            trafficLimit: null,
          };
        }),
        act: {
          start: Effect.fn("SolusVm2.start")(function* (account) {
            const machine = yield* existing(account);
            if (!isRunning(machine)) yield* order(on(machine, "start"));
          }),
          shutdown: Effect.fn("SolusVm2.shutdown")(function* (account) {
            const machine = yield* existing(account);
            if (isRunning(machine)) yield* order(on(machine, "stop").pipe(gently));
          }),
          reboot: Effect.fn("SolusVm2.reboot")(function* (account) {
            const machine = yield* existing(account);
            yield* order(isRunning(machine) ? on(machine, "restart").pipe(gently) : on(machine, "start"));
          }),
          /** Installs the system anew. What was on the disk is lost. SolusVM takes no password for it. */
          reinstall: Effect.fn("SolusVm2.reinstall")(function* (account) {
            const { osId } = yield* settingsFor(account, settings);
            const machine = yield* existing(account);
            yield* order(on(machine, "reinstall").pipe(bodyJsonUnsafe({ os: osId })));
          }),
        },
      };
    },
  }),
);
