/**
 * Servers of Hetzner Cloud, which wsctl calls machines. A token belongs to one
 * project of the operator, where all machines are; customers have no access to
 * Hetzner. The server of wsctl is the API itself, at `api.hetzner.cloud`.
 *
 * Every machine has a label with the ID of its service, which it gets as it is
 * made. So a machine that an earlier attempt made is found, and nothing is
 * done to one that does not have it.
 *
 * Hetzner does what it is asked in actions that end after it has answered.
 * They are waited for, as only their end tells whether something was done.
 *
 * Hetzner chooses a new password of root itself, which wsctl keeps as the
 * password of the service. It can do so only while the machine runs.
 *
 * What a machine uses is its traffic in the current billing period of Hetzner.
 * Hetzner does not tell how full the memory and the disk are, and the traffic
 * that it includes is a matter between Hetzner and the operator, not a limit
 * of the service.
 */
import { type Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Function,
  Number,
  Option,
  Record,
  Schedule,
  Schema,
  String,
  Struct,
} from "effect";
import type { Digest, SecureRandom } from "effect/crypto";
import { HttpClientRequest } from "effect/http";

import { hash } from "./ShadowPasswords.ts";

const Settings = Schema.Struct({ serverType: Setting.Line, image: Setting.Line, location: Setting.Line });

/** The label that has the ID of the service of a machine. */
const mark = "wsctl-service";

const Action = Schema.Struct({
  id: Schema.Int,
  status: Schema.Literals(["running", "success", "error"]),
  error: Schema.NullOr(Schema.Struct({ message: Schema.String })),
});
type Action = typeof Action.Type;

const Acted = Schema.Struct({ action: Action });

/** An address with the name to which it leads back. */
const Pointer = Schema.Struct({ ip: Schema.String, dns_ptr: Schema.String });

const Machine = Schema.Struct({
  id: Schema.Int,
  status: Schema.String,
  labels: Schema.Record(Schema.String, Schema.String),
  /** Its memory and its disk are in gigabytes. */
  server_type: Schema.Struct({
    id: Schema.Int,
    name: Schema.String,
    cores: Schema.Int,
    memory: Schema.Finite,
    disk: Schema.Finite,
  }),
  public_net: Schema.Struct({
    ipv4: Schema.NullOr(Pointer),
    /** A network of the machine, and the addresses in it that lead back to a name. */
    ipv6: Schema.NullOr(Schema.Struct({ ip: Schema.String, dns_ptr: Schema.NullOr(Schema.Array(Pointer)) })),
  }),
  /** In bytes, in the current billing period. Nothing while Hetzner has not counted yet. */
  outgoing_traffic: Schema.NullOr(Schema.Finite),
  ingoing_traffic: Schema.NullOr(Schema.Finite),
});
type Machine = typeof Machine.Type;

const One = Schema.Struct({ server: Machine });
const Several = Schema.Struct({ servers: Schema.Array(Machine) });
/** What was measured, each with the moment and what it was then, the latest last. */
const Metrics = Schema.Struct({
  metrics: Schema.Struct({
    time_series: Schema.Struct({
      cpu: Schema.optionalKey(Schema.Struct({ values: Schema.Array(Schema.Tuple([Schema.Finite, Schema.String])) })),
    }),
  }),
});

/** A new password of root, which counts once the action has succeeded. */
const Reset = Schema.Struct({ root_password: Schema.RedactedFromValue(Schema.String), action: Action });

/** A new machine, with what makes it and then starts it. */
const Made = Schema.Struct({ server: Machine, action: Action, next_actions: Schema.Array(Action) });

const Mistake = Schema.Struct({ error: Schema.Struct({ code: Schema.String, message: Schema.String }) });

/** What may be over when the same is asked again. */
const passing = ["conflict", "locked", "maintenance", "rate_limit_exceeded"];

/** What wsctl keeps of a machine. */
const Kept = Schema.Struct({ id: Schema.FiniteFromString.check(Schema.isInt()) });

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

const Command = Schema.fromJsonString(Schema.Array(Schema.String));

/** Runs a script of the shell with an argument, which the shell does not read as a part of it. */
const running = (script: string, argument: string) =>
  Schema.encodeEffect(Command)(["sh", "-c", script, "wsctl", argument]);

/**
 * Hetzner takes no root password, and keys only by the names that they have
 * in its project. So cloud-init sets both as the system starts for the first
 * time. Hetzner keeps what cloud-init is told, and tells it to every program
 * on the machine that asks. So this has only a hash of the password.
 */
const userDataFor = ({ password, sshKey }: Pick<Panel.Account, "password" | "sshKey">) =>
  Effect.gen(function* () {
    const commands = [
      yield* running(`printf 'root:%s\\n' "$1" | chpasswd -e`, yield* hash(password)),
      ...(sshKey === null
        ? []
        : [yield* running(`mkdir -p -m 700 /root/.ssh && printf '%s\\n' "$1" >> /root/.ssh/authorized_keys`, sshKey)]),
    ];
    return `#cloud-config\nruncmd:\n${Array.join(
      Array.map(commands, (command) => `- ${command}\n`),
      "",
    )}`;
  }).pipe(Effect.orDie);

/** Whether a machine is of a type, which the product may name by its name or by its ID. */
const isOfType = ({ server_type: { id, name } }: Machine, type: string): boolean => name === type || `${id}` === type;

const createdAs = ({ id, public_net: { ipv4 } }: Machine) => ({
  username: "root",
  data: { id: `${id}` },
  ...(ipv4 !== null && { ip: ipv4.ip }),
});

const addressOf = ({ dns_ptr, ip }: typeof Pointer.Type): Panel.MachineAddress => ({
  address: ip,
  reverse: Panel.hostIn(dns_ptr),
});

/** The network of IPv6 stands for itself, as nobody but the system of the machine knows which addresses of it are used. */
const addressesOf = ({ public_net: { ipv4, ipv6 } }: Machine): ReadonlyArray<Panel.MachineAddress> => [
  ...(ipv4 === null ? [] : [addressOf(ipv4)]),
  ...(ipv6 === null ? [] : [{ address: ipv6.ip, reverse: null }, ...Array.map(ipv6.dns_ptr ?? [], addressOf)]),
];

const { bodyJsonUnsafe, delete: del, get, post } = HttpClientRequest;

const on = ({ id }: Machine, action: string) => post(`/servers/${id}/actions/${action}`);

const connect = (http: Http.Http["Service"], server: Panel.Reached) => {
  const { base, client } = Panel.endpoint(http, server);

  /** Sends a request, and gives back an answer of success or of something that is not there. */
  const send = Effect.fn("Hetzner.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer = yield* Http.exchange(
      client,
      request.pipe(
        HttpClientRequest.prependUrl(`${base}/v1`),
        HttpClientRequest.bearerToken(server.secret),
        HttpClientRequest.acceptJson,
      ),
    );
    if (Http.isSuccess(answer) || answer.status === 404) return answer;
    const { code, message } = Option.match(yield* Effect.option(Http.json(Mistake)(answer)), {
      onNone: () => ({ code: "", message: `Hetzner answered with status ${answer.status}.` }),
      onSome: ({ error }) => error,
    });
    return yield* answer.status >= 500 || Array.contains(passing, code)
      ? Failure.unreachable(message)
      : Failure.refused(message);
  });

  const ask = <A>(request: HttpClientRequest.HttpClientRequest, data: Schema.Codec<A, unknown>) =>
    Effect.flatMap(send(request), (answer) =>
      answer.status === 404 ? Failure.refused("Hetzner does not know what was asked for.") : Http.json(data)(answer),
    );

  /** Waits for the end of an action, and fails if it did not succeed. */
  const settle = (action: Action) =>
    (action.status === "running"
      ? ask(get(`/actions/${action.id}`), Acted).pipe(
          Effect.map(Struct.get("action")),
          Effect.repeat({ schedule: Schedule.spaced("2 seconds"), until: ({ status }) => status !== "running" }),
          // A machine with a large disk takes minutes to be copied or made anew.
          Effect.timeoutOrElse({
            duration: "15 minutes",
            orElse: () => Failure.unreachable(`The action ${action.id} did not end within 15 minutes.`),
          }),
        )
      : Effect.succeed(action)
    ).pipe(
      Effect.flatMap(({ error, status }) =>
        status === "success" ? Effect.void : Failure.refused(error?.message ?? `The action ${action.id} failed.`),
      ),
    );

  /** Has Hetzner do something, and waits until it is done. */
  const perform = (request: HttpClientRequest.HttpClientRequest) =>
    Effect.flatMap(ask(request, Acted), ({ action }) => settle(action));

  /** The machine of a service, if it still exists. */
  const find = Effect.fn("Hetzner.find")(function* ({ data, id }: Panel.Held) {
    const { id: machine } = yield* Schema.decodeUnknownEffect(Kept)(data).pipe(
      Effect.catchTag("SchemaError", () => Failure.refused("It is not known which machine the service has.")),
    );
    const answer = yield* send(get(`/servers/${machine}`));
    if (answer.status === 404) return Option.none<Machine>();
    const { server: found } = yield* Http.json(One)(answer);
    return found.labels[mark] === id
      ? Option.some(found)
      : yield* Failure.refused(
          `The machine ${machine} does not have the label ${mark}=${id}. It may belong to someone else.`,
        );
  });

  const existing = (account: Panel.Held) =>
    Effect.flatMap(
      find(account),
      Option.match({ onNone: () => Failure.refused("The machine does not exist any more."), onSome: Effect.succeed }),
    );

  /** The machine that an earlier attempt has made for a service. */
  const findMade = (service: Domain.ServiceId) =>
    Effect.map(ask(get("/servers", { urlParams: { label_selector: `${mark}==${service}` } }), Several), ({ servers }) =>
      Array.head(servers),
    );

  /** Asks the system of a machine to end, and waits until it is off. */
  const shutDown = Effect.fn("Hetzner.shutDown")(function* (machine: Machine) {
    if (machine.status === "off") return;
    // The action ends when the machine has been asked, not when it is off.
    yield* perform(on(machine, "shutdown"));
    yield* ask(get(`/servers/${machine.id}`), One).pipe(
      Effect.repeat({ schedule: Schedule.spaced("2 seconds"), until: ({ server: { status } }) => status === "off" }),
      Effect.timeoutOrElse({
        duration: "5 minutes",
        orElse: () => Failure.unreachable("The machine did not shut down within 5 minutes."),
      }),
    );
  });

  /** How much of its processors a machine has used in the last minutes. Hetzner counts 100 for each processor. */
  const loadOf = Effect.fn("Hetzner.loadOf")(function* ({ id, server_type: { cores } }: Machine) {
    const end = yield* DateTime.now;
    const start = DateTime.subtract(end, { minutes: 5 });
    const urlParams = { type: "cpu", start: DateTime.formatIso(start), end: DateTime.formatIso(end) };
    const {
      metrics: { time_series },
    } = yield* ask(get(`/servers/${id}/metrics`, { urlParams }), Metrics);
    return Array.last(time_series.cpu?.values ?? []).pipe(
      Option.flatMap(([, used]) => Number.parse(used)),
      Option.map((used) => Math.min(used / 100 / cores, 1)),
      Option.getOrNull,
    );
  });

  return { ask, existing, find, findMade, loadOf, perform, settle, shutDown };
};

type Services = Digest.Digest | Http.Http | SecureRandom.SecureRandom;

export const hetzner = Panel.make({
  settings: Settings,
  access: ["key"],
  port: 443,
  // Customers have no user there.
  usernameLength: 32,
  options: ["serverType", "image", "location"],
  systems: ["image"],
  actions: ["start", "shutdown", "reboot", "reinstall"],
  takesKey: Function.constTrue,
  driver: Effect.map(Effect.context<Services>(), (services) => ({
    test: (server) =>
      Effect.asVoid(
        connect(Context.get(services, Http.Http), server).ask(get("/servers", { urlParams: { per_page: 1 } }), Several),
      ),
    open: (server, settings) => {
      const { ask, existing, find, findMade, loadOf, perform, settle, shutDown } = connect(
        Context.get(services, Http.Http),
        server,
      );

      const earlier = ({ id }: Panel.Account) => Effect.map(findMade(id), Option.map(createdAs));

      const start = Effect.fn("Hetzner.start")(function* (account: Panel.Account) {
        const machine = yield* existing(account);
        if (machine.status !== "running") yield* perform(on(machine, "poweron"));
      });

      return {
        earlier,
        create: Effect.fn("Hetzner.create")(function* (account) {
          const { image, location, serverType } = yield* settingsFor(account, settings);
          const made = yield* earlier(account);
          if (Option.isSome(made)) return made.value;
          const {
            action,
            next_actions,
            server: machine,
          } = yield* ask(
            post("/servers").pipe(
              bodyJsonUnsafe({
                name: account.domain ?? account.username,
                server_type: serverType,
                image,
                location,
                user_data: yield* userDataFor(account),
                labels: { [mark]: account.id },
              }),
            ),
            Made,
          );
          // The machine is made, and then started.
          yield* Effect.forEach([action, ...next_actions], settle, { discard: true });
          return createdAs(machine);
        }, Effect.provideContext(services)),
        // There is nothing in between. To suspend turns the machine off, hard.
        suspend: Effect.fn("Hetzner.suspend")(function* (account) {
          const machine = yield* existing(account);
          if (machine.status !== "off") yield* perform(on(machine, "poweroff"));
        }),
        unsuspend: start,
        terminate: (account) =>
          Effect.flatMap(
            find(account),
            Option.match({
              onNone: () => Effect.void,
              onSome: (machine) =>
                Panel.once(perform(del(`/servers/${machine.id}`)), Effect.map(find(account), Option.isNone)),
            }),
          ),
        // The disk grows with the type, after which Hetzner refuses a type with a smaller disk.
        change: Effect.fn("Hetzner.change")(function* (account) {
          const { serverType } = yield* settingsFor(account, settings);
          const machine = yield* existing(account);
          if (isOfType(machine, serverType)) return;
          yield* shutDown(machine);
          yield* perform(
            on(machine, "change_type").pipe(bodyJsonUnsafe({ server_type: serverType, upgrade_disk: true })),
          );
        }),
        usage: Effect.fn("Hetzner.usage")(function* (account) {
          const { ingoing_traffic, outgoing_traffic } = yield* existing(account);
          if (ingoing_traffic === null || outgoing_traffic === null) {
            return yield* Failure.unreachable("Hetzner does not tell yet what the machine uses.");
          }
          return {
            diskMegabytes: null,
            diskLimit: null,
            trafficMegabytes: Math.round((ingoing_traffic + outgoing_traffic) / 1024 ** 2),
            trafficLimit: null,
          };
        }),
        machine: Effect.fn("Hetzner.machine")(function* (account) {
          const machine = yield* existing(account);
          const { cores, disk, memory } = machine.server_type;
          const isRunning = machine.status === "running";
          return {
            isRunning,
            cores,
            load: isRunning ? yield* loadOf(machine) : null,
            memoryMegabytes: null,
            memoryLimit: memory * 1024,
            diskMegabytes: null,
            diskLimit: disk * 1024,
            addresses: addressesOf(machine),
          };
        }),
        newPassword: Effect.fn("Hetzner.newPassword")(function* (account) {
          const machine = yield* existing(account);
          if (machine.status !== "running")
            return yield* Failure.refused("Hetzner makes a new password only while the machine runs.");
          const { action, root_password } = yield* ask(on(machine, "reset_password"), Reset);
          yield* settle(action);
          return root_password;
        }),
        nameAddress: Effect.fn("Hetzner.nameAddress")(function* (account, address, name) {
          const machine = yield* existing(account);
          yield* perform(on(machine, "change_dns_ptr").pipe(bodyJsonUnsafe({ ip: address, dns_ptr: name })));
        }),
        act: {
          start,
          shutdown: Effect.fn("Hetzner.shutdown")(function* (account) {
            const machine = yield* existing(account);
            if (machine.status === "running") yield* perform(on(machine, "shutdown"));
          }),
          reboot: Effect.fn("Hetzner.reboot")(function* (account) {
            const machine = yield* existing(account);
            yield* perform(on(machine, machine.status === "running" ? "reboot" : "poweron"));
          }),
          /** Installs the image anew, with the password of the service. What was on the disk is lost. */
          reinstall: Effect.fn("Hetzner.reinstall")(function* (account) {
            const { image } = yield* settingsFor(account, settings);
            const machine = yield* existing(account);
            yield* perform(
              on(machine, "rebuild").pipe(bodyJsonUnsafe({ image, user_data: yield* userDataFor(account) })),
            );
          }, Effect.provideContext(services)),
        },
      };
    },
  })),
});
