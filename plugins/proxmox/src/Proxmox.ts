/**
 * Containers and virtual machines of Proxmox VE, which it calls guests. The
 * user name of the server is that of an API token, as in `root@pam!billing`.
 *
 * Proxmox gives the ID of a guest that was deleted to the next one. So every
 * guest has a tag with the ID of its service, and nothing is done to one that
 * does not have it.
 *
 * Most changes are tasks that go on after Proxmox has answered. They are
 * waited for, as only their end tells whether something was done.
 */
import { type Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  Effect,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Redacted,
  Schedule,
  Schema,
  String,
  Struct,
} from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";
import * as NetAddress from "effect/net/NetAddress";

const Whole = Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));

/** What is asked for one type of guest alone. What it is made from may be left to an option of the customer. */
const ofContainers = { setting: "guest", is: "lxc", isDemanded: false };
const neededByContainers = { ...ofContainers, isDemanded: true };
const ofMachines = { setting: "guest", is: "qemu", isDemanded: false };

const Settings = Setting.Struct({
  node: Setting.Line,
  guest: Setting.Choice(["lxc", "qemu"]),
  /** The template volume of containers. */
  template: Setting.when(ofContainers, Setting.OptionalLine),
  /** The ID of the virtual machine to clone. */
  clone: Setting.when(ofMachines, Setting.optional(Whole)),
  cores: Whole,
  memoryMegabytes: Whole,
  /** Virtual machines keep the disk of their template, and its network. */
  diskGigabytes: Setting.when(neededByContainers, Setting.optional(Whole)),
  storage: Setting.Line,
  bridge: Setting.when(neededByContainers, Setting.OptionalLine),
  /** Whether the template of a virtual machine has a drive for cloud-init. */
  cloudInit: Setting.when(ofMachines, Setting.Flag),
  start: Setting.Flag,
});

const Version = Schema.Struct({ version: Schema.NonEmptyString });

/** The ID of a guest, which is a number or a text, depending on the version and the question. */
const GuestId = Schema.Union([Schema.Int, Schema.FiniteFromString.check(Schema.isInt())]);

const GuestType = Schema.Literals(["lxc", "qemu"]);
const Tags = Schema.optionalKey(Schema.String);

/** The guests of all nodes. */
const Guests = Schema.Array(
  Schema.Struct({
    node: Schema.String,
    type: GuestType,
    vmid: GuestId,
    name: Schema.optionalKey(Schema.String),
    tags: Tags,
  }),
);

/** The guests of one type on one node. */
const Neighbours = Schema.Array(Schema.Struct({ vmid: GuestId, name: Schema.optionalKey(Schema.String), tags: Tags }));

interface Guest {
  readonly node: string;
  readonly type: typeof GuestType.Type;
  readonly vmid: number;
}

const Condition = Schema.Struct({ status: Schema.String });

/** In bytes. */
const Disk = Schema.Struct({ disk: Schema.Finite, maxdisk: Schema.Finite });

/** What a guest does, with sizes in bytes. Of the disk of a virtual machine Proxmox only knows how large it is. */
const Doing = Schema.Struct({
  status: Schema.String,
  /** How much of its processors is in use, of which 1 is all. */
  cpu: Schema.optionalKey(Schema.Finite),
  cpus: Schema.optionalKey(Schema.Finite),
  mem: Schema.optionalKey(Schema.Finite),
  maxmem: Schema.optionalKey(Schema.Finite),
  disk: Schema.optionalKey(Schema.Finite),
  maxdisk: Schema.optionalKey(Schema.Finite),
});

/** What the system of a guest says of a network card. Older versions tell one address of each kind of a container. */
const Card = Schema.Struct({
  "hardware-address": Schema.optionalKey(Schema.String),
  hwaddr: Schema.optionalKey(Schema.String),
  "ip-addresses": Schema.optionalKey(Schema.Array(Schema.Struct({ "ip-address": Schema.optionalKey(Schema.String) }))),
  inet: Schema.optionalKey(Schema.String),
  inet6: Schema.optionalKey(Schema.String),
});

/** Everything that is set of a guest. Its network cards are in `net0` and so on. */
const Configured = Schema.Record(Schema.String, Schema.Unknown);

const Volumes = Schema.Struct({ rootfs: Schema.String });

const TaskId = Schema.String.check(Schema.isStartingWith("UPID:"));
const Tasks = Schema.Array(Schema.Struct({ upid: TaskId }));
const Progress = Schema.Struct({ status: Schema.String, exitstatus: Schema.optionalKey(Schema.String) });

/**
 * An answer in the format that Proxmox has for its own web interface. The one
 * for others may have the reason of a refusal nowhere but in the status line.
 */
const Reply = <A>(data: Schema.Codec<A, unknown>) =>
  Schema.Union([
    Schema.Struct({ success: Schema.Literal(1), data }),
    Schema.Struct({
      success: Schema.Literal(0),
      message: Schema.optionalKey(Schema.String),
      /** What is wrong with each parameter. */
      errors: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    }),
  ]);

type Settings = typeof Settings.Type;

const Choices = Schema.toCodecStringTree(Settings.mapFields(Struct.map(Schema.optionalKey)));

/** What the customer chose, and what the product says about the rest. A guest that is several of one has their resources. */
const settingsFor = (
  { options, quantity }: Panel.Account,
  settings: Settings,
): Effect.Effect<Settings, Failure.ModuleError> =>
  Schema.decodeEffect(Choices)(Record.filter(options, String.isNonEmpty)).pipe(
    Effect.catchTag("SchemaError", (error) =>
      Failure.refused(`The options of the service do not fit: ${error.message}`),
    ),
    Effect.map((choices) => ({ ...settings, ...choices })),
    Effect.map(({ cores, diskGigabytes, memoryMegabytes, ...others }) => ({
      ...others,
      cores: cores * quantity,
      memoryMegabytes: memoryMegabytes * quantity,
      diskGigabytes: diskGigabytes === null ? null : diskGigabytes * quantity,
    })),
  );

const tagOf = (service: Domain.ServiceId): string => `wsctl-${service}`;

/** Whether a guest is that of a service. As long as it is being made it has no tag, but the name of the tag. */
const isOf =
  (service: Domain.ServiceId) =>
  ({ name, tags = "" }: { readonly name?: string; readonly tags?: string | undefined }): boolean =>
    name === tagOf(service) || Array.contains(String.split(/[;, ]/)(tags), tagOf(service));

const hostNameOf = ({ domain }: Panel.Account, vmid: number): string => domain ?? `vm${vmid}`;

const pathOf = (...parts: ReadonlyArray<number | string>): string =>
  Array.join(
    Array.map(parts, (part) => `/${encodeURIComponent(part)}`),
    "",
  );

const pathTo = ({ node, type, vmid }: Guest, ...parts: ReadonlyArray<string>): string =>
  pathOf("nodes", node, type, vmid, ...parts);

const { bodyUrlParams, delete: del, get, post, put } = HttpClientRequest;

/**
 * What makes a guest. A virtual machine cannot have a tag while it is cloned,
 * so the tag is its name until then. A container is made anew over one that
 * has the ID already if `isAnew`.
 */
const creation = (
  account: Panel.Account,
  { bridge, cores, diskGigabytes, guest, memoryMegabytes, node, storage }: Settings,
  source: number | string,
  vmid: number,
  isAnew = false,
): HttpClientRequest.HttpClientRequest =>
  guest === "lxc"
    ? post(pathOf("nodes", node, guest)).pipe(
        bodyUrlParams({
          vmid,
          ostemplate: source,
          hostname: hostNameOf(account, vmid),
          tags: tagOf(account.id),
          password: account.password,
          ...(account.sshKey === null ? {} : { "ssh-public-keys": account.sshKey }),
          cores,
          memory: memoryMegabytes,
          rootfs: `${storage}:${diskGigabytes}`,
          net0: `name=eth0,bridge=${bridge},ip=dhcp`,
          unprivileged: 1,
          ...(isAnew ? { force: 1 } : {}),
        }),
      )
    : post(pathOf("nodes", node, guest, source, "clone")).pipe(
        bodyUrlParams({ newid: vmid, name: tagOf(account.id), full: 1, storage }),
      );

/** A container gets its key as it is made, and a virtual machine from cloud-init. */
const takesKey = ({ cloudInit, guest }: Settings): boolean => guest === "lxc" || cloudInit;

/** Backups, snapshots and the like lock a guest for a while. What they prevent may be possible later. */
const deny = (detail: string): Effect.Effect<never, Failure.ModuleError> =>
  /is locked \(|can't lock file/.test(detail) ? Failure.unreachable(detail) : Failure.refused(detail);

/** A size as Proxmox writes it. */
const sizeOf = (gigabytes: number): string => (gigabytes % 1024 === 0 ? `${gigabytes / 1024}T` : `${gigabytes}G`);

const megabytes = (bytes: number): number => Math.round(bytes / 1024 ** 2);

const megabytesIn = (bytes: number | undefined): number | null => (bytes === undefined ? null : megabytes(bytes));

/**
 * The network cards that Proxmox has given to a guest, by their hardware addresses. Its system may have others of its
 * own, such as those of containers in it, whose addresses lead nobody to it.
 */
const cardsIn = (configured: typeof Configured.Type): ReadonlyArray<string> =>
  Array.flatMap(Record.toEntries(configured), ([name, value]) =>
    /^net\d+$/u.test(name) && Predicate.isString(value)
      ? Array.map(Option.toArray(String.match(/[\da-f]{2}(?::[\da-f]{2}){5}/iu)(value)), ([address]) =>
          String.toUpperCase(address),
        )
      : [],
  );

/** The addresses that others can use, among those that the system of a guest has on some of its cards. */
const addressesOn = (given: ReadonlyArray<string>, cards: ReadonlyArray<typeof Card.Type>) =>
  pipe(
    Array.filter(cards, ({ "hardware-address": address, hwaddr }) =>
      Array.contains(given, String.toUpperCase(address ?? hwaddr ?? "")),
    ),
    Array.flatMap(({ inet, inet6, "ip-addresses": several = [] }) => [
      ...Array.map(several, ({ "ip-address": address }) => address),
      inet,
      inet6,
    ]),
    Array.filterMap((text = "") => NetAddress.ipFromString(String.replace(/\/.*$/u, "")(text))),
    Array.filter((address) => !NetAddress.isLinkLocal(address) && !NetAddress.isLoopback(address)),
    Array.sortWith(NetAddress.width, Order.Number),
    Array.map((address): Panel.MachineAddress => ({ address: NetAddress.formatIp(address), reverse: null })),
    Array.dedupeWith((one, other) => one.address === other.address),
  );

const connect = (http: Http.Http["Service"], server: Panel.Reached) => {
  const { base, client } = Panel.endpoint(http, server);

  const ask = Effect.fn("Proxmox.ask")(function* <A>(
    request: HttpClientRequest.HttpClientRequest,
    data: Schema.Codec<A, unknown>,
  ) {
    const answer = yield* Http.exchange(
      client,
      request.pipe(
        HttpClientRequest.prependUrl(`${base}/api2/extjs`),
        HttpClientRequest.setHeader("Authorization", `PVEAPIToken=${server.username}=${Redacted.value(server.secret)}`),
      ),
    );
    if (answer.status === 401) return yield* Failure.refused("Proxmox does not accept the token.");
    if (!Http.isSuccess(answer)) return yield* Failure.unreachable(`Proxmox answered with status ${answer.status}.`);
    const reply = yield* Http.json(Reply(data))(answer);
    if (reply.success === 1) return reply.data;
    const { errors = {}, message = "" } = reply;
    const details = Array.map(Record.toEntries(errors), ([parameter, error]) => `${parameter}: ${String.trim(error)}`);
    return yield* deny(String.trim(`${String.trim(message)} ${Array.join(details, "; ")}`));
  });

  /** Waits for the end of a task and tells how it ended. */
  const endOf = (node: string, task: string) =>
    ask(get(pathOf("nodes", node, "tasks", task, "status")), Progress).pipe(
      Effect.repeat({ schedule: Schedule.spaced("2 seconds"), until: ({ status }) => status === "stopped" }),
      // The clone of a large disk takes minutes.
      Effect.timeoutOrElse({
        duration: "15 minutes",
        orElse: () => Failure.unreachable(`The task ${task} did not end within 15 minutes.`),
      }),
      Effect.map(({ exitstatus = "" }) => exitstatus),
    );

  /** Has a task done, and waits until it is. */
  const perform = Effect.fn("Proxmox.perform")(function* (node: string, request: HttpClientRequest.HttpClientRequest) {
    const task = yield* ask(request, TaskId);
    const end = yield* endOf(node, task);
    const isDone = end === "OK" || String.startsWith("WARNINGS")(end);
    return isDone ? undefined : yield* deny(end || `The task ${task} failed.`);
  });

  const isRunning = (guest: Guest) =>
    Effect.map(ask(get(pathTo(guest, "status", "current")), Condition), ({ status }) => status !== "stopped");

  const start = Effect.fn("Proxmox.start")(function* (guest: Guest) {
    if (!(yield* isRunning(guest))) yield* perform(guest.node, post(pathTo(guest, "status", "start")));
  });

  /** Turns a guest off, without asking it. */
  const stop = Effect.fn("Proxmox.stop")(function* (guest: Guest) {
    if (yield* isRunning(guest)) yield* perform(guest.node, post(pathTo(guest, "status", "stop")));
  });

  /** Asks the system of a guest to end, as the power button of a computer does, and waits until it has. */
  const shutdown = Effect.fn("Proxmox.shutdown")(function* (guest: Guest) {
    if (yield* isRunning(guest)) yield* perform(guest.node, post(pathTo(guest, "status", "shutdown")));
  });

  /** Ends the system of a guest and starts it again. One that is off is only started. */
  const reboot = Effect.fn("Proxmox.reboot")(function* (guest: Guest) {
    yield* (yield* isRunning(guest)) ? perform(guest.node, post(pathTo(guest, "status", "reboot"))) : start(guest);
  });

  /** Deletes a guest with its disks, and takes it off the lists of what is backed up and replicated. */
  const remove = Effect.fn("Proxmox.remove")(function* (guest: Guest) {
    yield* stop(guest);
    yield* perform(guest.node, del(pathTo(guest), { urlParams: { purge: 1 } }));
  });

  const configure = (guest: Guest, parameters: UrlParams.Input) =>
    ask(put(pathTo(guest, "config")).pipe(bodyUrlParams(parameters)), Schema.Unknown);

  /** Gives a container a disk of another size. Proxmox refuses to make one smaller. */
  const resize = Effect.fn("Proxmox.resize")(function* (guest: Guest, gigabytes: number) {
    const size = sizeOf(gigabytes);
    const { rootfs } = yield* ask(get(pathTo(guest, "config")), Volumes);
    if (Array.contains(String.split(rootfs, ","), `size=${size}`)) return;
    yield* perform(guest.node, put(pathTo(guest, "resize")).pipe(bodyUrlParams({ disk: "rootfs", size })));
  });

  /**
   * What the system of a guest says of its network cards. That of a virtual machine says it only if the agent of QEMU
   * runs there.
   */
  const cardsOf = (guest: Guest) =>
    guest.type === "lxc"
      ? ask(get(pathTo(guest, "interfaces")), Schema.Array(Card))
      : ask(get(pathTo(guest, "agent", "network-get-interfaces")), Schema.Struct({ result: Schema.Array(Card) })).pipe(
          Effect.map(Struct.get("result")),
          Effect.catchIf(Failure.isRefusal, () => Effect.succeed([])),
        );

  /** The addresses of a guest that runs. */
  const addressesOf = Effect.fn("Proxmox.addressesOf")(function* (guest: Guest) {
    const given = cardsIn(yield* ask(get(pathTo(guest, "config")), Configured));
    return addressesOn(given, yield* cardsOf(guest));
  });

  /** Whether an ID can be given to a guest. */
  const isFree = (vmid: number | string) =>
    ask(get("/cluster/nextid", { urlParams: { vmid } }), GuestId).pipe(
      Effect.as(true),
      Effect.catchIf(Failure.isRefusal, () => Effect.succeed(false)),
    );

  /** The guest of a service, wherever it was moved to, if it still exists. */
  const find = Effect.fn("Proxmox.find")(function* ({ data: { vmid }, id }: Panel.Held) {
    if (vmid === undefined) return yield* Failure.refused("It is not known which guest the service has.");
    const guests = yield* ask(get("/cluster/resources", { urlParams: { type: "vm" } }), Guests);
    const found = Array.findFirst(guests, (guest) => `${guest.vmid}` === vmid);
    if (Option.isSome(found)) {
      return isOf(id)(found.value)
        ? found
        : yield* Failure.refused(
            `The guest ${vmid} does not have the tag ${tagOf(id)}. It may belong to someone else.`,
          );
    }
    // A guest that the token may not see is not listed, as if it did not exist.
    return (yield* isFree(vmid))
      ? found
      : yield* Failure.refused(`Proxmox does not list the guest ${vmid}, but does not call its ID free either.`);
  });

  const existing = (account: Panel.Held) =>
    Effect.flatMap(
      find(account),
      Option.match({ onNone: () => Failure.refused("The guest does not exist any more."), onSome: Effect.succeed }),
    );

  /**
   * Looks for a guest that an earlier attempt has made for a service. It has
   * neither its name nor its tag before it is complete, so what is being made
   * at the moment is waited for.
   */
  const findMade = Effect.fn("Proxmox.findMade")(function* (service: Domain.ServiceId, { guest, node }: Settings) {
    const typefilter = guest === "lxc" ? "vzcreate" : "qmclone";
    const tasks = yield* ask(
      get(pathOf("nodes", node, "tasks"), { urlParams: { source: "active", typefilter } }),
      Tasks,
    );
    yield* Effect.forEach(tasks, ({ upid }) => endOf(node, upid), { concurrency: "unbounded", discard: true });
    const neighbours = yield* ask(get(pathOf("nodes", node, guest)), Neighbours);
    return Option.map(Array.findFirst(neighbours, isOf(service)), ({ vmid }) => vmid);
  });

  const make = Effect.fn("Proxmox.make")(function* (account: Panel.Account, wanted: Settings, source: number | string) {
    const vmid = yield* ask(get("/cluster/nextid"), GuestId);
    yield* perform(wanted.node, creation(account, wanted, source, vmid)).pipe(
      // If the ID is taken now, another guest that was made at the same time
      // has got it. The next attempt is given another one.
      Effect.catchIf(Failure.isRefusal, (refusal) =>
        Effect.flatMap(isFree(vmid), (free) => (free ? Effect.fail(refusal) : Failure.unreachable(refusal.detail))),
      ),
    );
    return vmid;
  });

  return {
    addressesOf,
    ask,
    configure,
    existing,
    find,
    findMade,
    make,
    perform,
    reboot,
    remove,
    resize,
    shutdown,
    start,
    stop,
  };
};

/** What the product says the guests are made from, if it says it for this type of guest. */
const sourceOf = (wanted: Settings) => {
  const source = wanted.guest === "lxc" ? wanted.template : wanted.clone;
  // The customer may have chosen a container where the product describes a machine.
  const isDescribed = wanted.guest === "qemu" || (wanted.diskGigabytes !== null && wanted.bridge !== "");
  return source === "" || source === null || !isDescribed
    ? Failure.refused("The product does not say what its guests are made from.")
    : Effect.succeed(source);
};

export const proxmox = Panel.make({
  settings: Settings,
  access: ["user"],
  port: 8006,
  usernameLength: 32,
  options: [
    "node",
    "guest",
    "template",
    "clone",
    "cores",
    "memoryMegabytes",
    "diskGigabytes",
    "storage",
    "bridge",
    "cloudInit",
    "start",
  ],
  systems: ["template", "clone"],
  actions: ["start", "shutdown", "reboot", "reinstall"],
  takesKey,
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) => Effect.asVoid(connect(http, server).ask(get("/version"), Version)),
    open: (server, settings) => {
      const {
        addressesOf,
        ask,
        configure,
        existing,
        find,
        findMade,
        make,
        perform,
        reboot,
        remove,
        resize,
        shutdown,
        start,
        stop,
      } = connect(http, server);

      /** Gives a virtual machine what it cannot have while it is cloned, and starts a guest if it is to. */
      const finish = Effect.fn("Proxmox.finish")(function* (account: Panel.Account, wanted: Settings, guest: Guest) {
        if (guest.type === "qemu") {
          yield* configure(guest, {
            name: hostNameOf(account, guest.vmid),
            tags: tagOf(account.id),
            cores: wanted.cores,
            memory: wanted.memoryMegabytes,
            ...(wanted.cloudInit
              ? {
                  ciuser: account.username,
                  cipassword: account.password,
                  // Proxmox wants it encoded, although the whole request is so once more.
                  ...(account.sshKey === null ? {} : { sshkeys: encodeURIComponent(account.sshKey) }),
                  ipconfig0: "ip=dhcp",
                }
              : {}),
          });
        }
        if (wanted.start) yield* start(guest);
      });

      /**
       * Makes a guest anew from what it was made from, with the same ID. What
       * was on its disks is lost. A virtual machine is deleted and cloned again.
       */
      const reinstall = Effect.fn("Proxmox.reinstall")(function* (account: Panel.Account) {
        const guest = yield* existing(account);
        const wanted = { ...(yield* settingsFor(account, settings)), guest: guest.type };
        const source = yield* sourceOf(wanted);
        yield* stop(guest);
        if (guest.type === "lxc") {
          yield* perform(guest.node, creation(account, { ...wanted, node: guest.node }, source, guest.vmid, true));
        } else {
          yield* perform(guest.node, del(pathTo(guest), { urlParams: { purge: 1 } }));
          yield* perform(wanted.node, creation(account, wanted, source, guest.vmid));
        }
        yield* finish(account, wanted, { ...guest, node: guest.type === "lxc" ? guest.node : wanted.node });
      });

      const usage = Effect.fn("Proxmox.usage")(function* (account: Panel.Held) {
        const guest = yield* existing(account);
        const { disk, maxdisk } = yield* ask(get(pathTo(guest, "status", "current")), Disk);
        return {
          diskMegabytes: megabytes(disk),
          diskLimit: megabytes(maxdisk),
          // Proxmox counts from the last start of the guest.
          trafficMegabytes: null,
          trafficLimit: null,
        };
      });

      return {
        earlier: Effect.fn("Proxmox.earlier")(function* (account) {
          const made = yield* findMade(account.id, yield* settingsFor(account, settings));
          return Option.map(made, (vmid) => ({ username: account.username, data: { vmid: `${vmid}` } }));
        }),
        create: Effect.fn("Proxmox.create")(function* (account) {
          const wanted = yield* settingsFor(account, settings);
          const { guest: type, node } = wanted;
          if (account.sshKey !== null && !takesKey(wanted)) {
            return yield* Failure.unsupported("Proxmox can give a virtual machine an SSH key only through cloud-init.");
          }
          const source = yield* sourceOf(wanted);
          const made = yield* findMade(account.id, wanted);
          const vmid = Option.isSome(made) ? made.value : yield* make(account, wanted, source);
          const guest = { node, type, vmid };
          yield* finish(account, wanted, guest).pipe(
            Effect.tapError((error) =>
              Failure.isRefusal(error) && Option.isNone(made) ? Effect.ignore(remove(guest)) : Effect.void,
            ),
          );
          return { username: type === "lxc" ? "root" : account.username, data: { vmid: `${vmid}` } };
        }),
        // There is no place for the reason.
        suspend: (account) => Effect.flatMap(existing(account), stop),
        unsuspend: (account) => Effect.flatMap(existing(account), start),
        terminate: (account) =>
          Effect.flatMap(find(account), Option.match({ onNone: () => Effect.void, onSome: remove })),
        change: Effect.fn("Proxmox.change")(function* (account) {
          const { cores, diskGigabytes, memoryMegabytes } = yield* settingsFor(account, settings);
          const guest = yield* existing(account);
          yield* configure(guest, { cores, memory: memoryMegabytes });
          if (guest.type === "lxc" && diskGigabytes !== null) yield* resize(guest, diskGigabytes);
        }),
        // It counts when cloud-init runs next, which is when the guest starts.
        setPassword: Effect.fn("Proxmox.setPassword")(function* (account) {
          const { cloudInit, guest: type } = yield* settingsFor(account, settings);
          if (type === "lxc" || !cloudInit) {
            return yield* Failure.unsupported("Proxmox can set the password of a guest only through cloud-init.");
          }
          return yield* configure(yield* existing(account), { cipassword: account.password });
        }),
        machine: Effect.fn("Proxmox.machine")(function* (account) {
          const guest = yield* existing(account);
          const doing = yield* ask(get(pathTo(guest, "status", "current")), Doing);
          const isRunning = doing.status !== "stopped";
          return {
            isRunning,
            cores: doing.cpus ?? null,
            load: isRunning ? (doing.cpu ?? null) : null,
            memoryMegabytes: isRunning ? megabytesIn(doing.mem) : null,
            memoryLimit: megabytesIn(doing.maxmem),
            diskMegabytes: guest.type === "lxc" && isRunning ? megabytesIn(doing.disk) : null,
            diskLimit: megabytesIn(doing.maxdisk),
            addresses: isRunning ? yield* addressesOf(guest) : [],
          };
        }),
        // Proxmox does not know how much of its disk a virtual machine uses.
        ...(settings.guest === "lxc" ? { usage } : {}),
        act: {
          start: (account) => Effect.flatMap(existing(account), start),
          shutdown: (account) => Effect.flatMap(existing(account), shutdown),
          reboot: (account) => Effect.flatMap(existing(account), reboot),
          reinstall,
        },
      };
    },
  })),
});
