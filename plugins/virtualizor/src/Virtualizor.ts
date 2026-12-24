/**
 * Virtual machines of Virtualizor, through its API for administrators. The
 * user name of the server is the key of an API pair, and the secret is its
 * password. Both go into the address of every request, with a signature that
 * is made anew each time.
 *
 * Virtualizor answers with status 200 also when it refuses, and names what is
 * wrong in `error`. A machine belongs to a user, whom it knows by the e-mail
 * address, and all machines of a customer share one user there. Users stay
 * when their machines are deleted, as nothing tells which of them wsctl made.
 *
 * Nothing on a machine can carry a mark of wsctl. If the answer to its
 * creation got lost, the machine of a service is the one of its owner with
 * its host name. After that, it is the one whose ID wsctl keeps, as long as it
 * belongs to the same user.
 *
 * Virtualizor does most of the work in tasks after it has answered. They are
 * not waited for, as its documentation gives two meanings of their status.
 *
 * The password of root is not changed. Virtualizor takes a new one only when
 * it installs the machine anew, or together with settings of the machine
 * that it resets to their defaults where the request leaves them out.
 */
import { Failure, Http, Panel, Random, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  type Context,
  Effect,
  Option,
  Predicate,
  Record,
  Redacted,
  Schema,
  SchemaGetter,
  String,
  Struct,
} from "effect";
import { Digest, type SecureRandom } from "effect/crypto";
import { HttpClientRequest, type UrlParams } from "effect/http";

const Whole = Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));
const Count = Setting.Number.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

const Settings = Schema.Struct({
  /** The plan gives a machine all that the product does not set. */
  planId: Whole,
  /** The template of the operating system. */
  osId: Whole,
  /** The server where machines are made. The master is 0. */
  serverId: Count,
  /** How many IPv4 addresses a machine gets. */
  ips: Count,
  cores: Setting.optional(Whole),
  memoryMegabytes: Setting.optional(Whole),
});

const usualPort = 4085;

/** An ID, which Virtualizor writes as a number or as a text. */
const Id = Schema.Union([Schema.Int, Schema.FiniteFromString.check(Schema.isInt())]);
const Amount = Schema.Union([Schema.Finite, Schema.FiniteFromString]);

/** Entries by their IDs, or in a list. PHP writes none as an empty list. */
const Entries = <A>(entry: Schema.Codec<A, unknown>) =>
  Schema.Union([
    Schema.Record(Schema.String, entry).pipe(
      Schema.decodeTo(Schema.Array(Schema.toType(entry)), {
        decode: SchemaGetter.transform(Record.values),
        encode: SchemaGetter.forbiddenEncoding,
      }),
    ),
    Schema.Array(entry),
  ]);

/** What Virtualizor could not do. */
const Verdict = Schema.Struct({ error: Schema.optionalKey(Entries(Schema.String)) });

const Machine = Schema.Struct({ vpsid: Id, hostname: Schema.String, uid: Id });
const Machines = Schema.Struct({ vs: Schema.optionalKey(Entries(Machine)) });
type Machine = typeof Machine.Type;

/** One machine, as it is managed. */
const Managed = Schema.Struct({ vps: Schema.Struct({ vpsid: Id, uid: Id }) });

const Users = Schema.Struct({ users: Schema.optionalKey(Entries(Schema.Struct({ uid: Id, email: Schema.String }))) });
const Added = Schema.Struct({ uid: Id });

/** Whether machines run, by their IDs. */
const Running = Schema.Struct({
  status: Schema.Record(Schema.String, Schema.Union([Schema.Literals(["0", "1"]), Schema.Literals([0, 1])])),
});

/** Disk and traffic in gigabytes. A machine without a limit of traffic has 0. */
const Statistics = Schema.Struct({
  vps_data: Schema.optionalKey(
    Entries(Schema.Struct({ vpsid: Id, used_disk: Amount, disk: Amount, used_bandwidth: Amount, bandwidth: Amount })),
  ),
});

/** What wsctl keeps of a machine. */
const Kept = Schema.Struct({ vpsid: Schema.FiniteFromString, uid: Schema.FiniteFromString });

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

const megabytesPerGigabyte = 1024;

/** Virtualizor counts disks and traffic in whole gigabytes. */
const inGigabytes = (limit: Panel.Limit, megabytes: number): Effect.Effect<number, Failure.ModuleError> =>
  megabytes % megabytesPerGigabyte === 0
    ? Effect.succeed(megabytes / megabytesPerGigabyte)
    : Failure.refused(`Virtualizor takes the ${limit} in whole gigabytes.`);

/** What a machine gets besides its plan, in the names and units of Virtualizor. */
const resourcesOf = Effect.fn("Virtualizor.resources")(function* (
  { options }: Panel.Account,
  { cores, memoryMegabytes }: Settings,
) {
  const { disk, traffic } = yield* Panel.limitsOf(options);
  if (disk === null) return yield* Failure.refused("The disk of a machine cannot be unlimited.");
  return Record.getSomes({
    cores: Option.fromNullishOr(cores),
    ram: Option.fromNullishOr(memoryMegabytes),
    space: Predicate.isNumber(disk) ? Option.some(yield* inGigabytes("disk", disk)) : Option.none(),
    bandwidth:
      traffic === null
        ? Option.some(0)
        : Predicate.isNumber(traffic)
          ? Option.some(yield* inGigabytes("traffic", traffic))
          : Option.none(),
  });
});

const hostNameOf = ({ domain, username }: Panel.Account): string => domain ?? username;

const keptOf = ({ data }: Pick<Panel.Held, "data">) =>
  Schema.decodeUnknownEffect(Kept)(data).pipe(
    Effect.catchTag("SchemaError", () => Failure.refused("It is not known which machine the service has.")),
  );

const belongsElsewhere = (vpsid: number) =>
  Failure.refused(`The machine ${vpsid} belongs to another user of Virtualizor.`);

/** Virtualizor lists 50 entries on a page, unless it is asked for another number. */
const pageLength = 50;

const characters = "abcdefghijklmnopqrstuvwxyz0123456789";
const encoder = new TextEncoder();

type Parameters = Readonly<Record<string, UrlParams.Coercible>>;

/** A command, whose parameters are all in the address. */
const command = (act: string, parameters: Parameters = {}) =>
  HttpClientRequest.get("/index.php", { urlParams: { act, ...parameters } });

/** A command that changes something. Only the command and what it acts on are in the address. */
const order = (act: string, address: Parameters, body: Parameters) =>
  HttpClientRequest.post("/index.php", { urlParams: { act, ...address } }).pipe(HttpClientRequest.bodyUrlParams(body));

const connect = (
  http: Http.Http["Service"],
  signing: Context.Context<Digest.Digest | SecureRandom.SecureRandom>,
  server: Panel.Server,
) => {
  const { base, client } = Panel.endpoint(http, server, usualPort);

  /** A random text with the digest of it and the password, which is all that Virtualizor checks of it. */
  const signature = Effect.gen(function* () {
    const salt = yield* Random.text(8, characters);
    const digest = yield* Digest.Digest;
    const hash = yield* digest.digestHex(Digest.md5, encoder.encode(`${Redacted.value(server.secret)}${salt}`));
    return `${salt}${hash}`;
  }).pipe(Effect.provideContext(signing));

  const ask = Effect.fn("Virtualizor.ask")(function* <A>(
    request: HttpClientRequest.HttpClientRequest,
    data: Schema.Codec<A, unknown>,
  ) {
    const answer = yield* Http.exchange(
      client,
      request.pipe(
        HttpClientRequest.prependUrl(base),
        HttpClientRequest.appendUrlParams({
          adminapikey: server.username,
          adminapipass: server.secret,
          api: "json",
          apikey: yield* signature,
        }),
      ),
    );
    if (!Http.isSuccess(answer))
      return yield* Failure.unreachable(`Virtualizor answered with status ${answer.status}.`);
    const { error = [] } = yield* Http.json(Verdict)(answer);
    if (Array.isReadonlyArrayNonEmpty(error))
      return yield* Failure.refused(Array.join(Array.map(error, String.trim), " "));
    return yield* Http.json(data)(answer);
  });

  /** All machines, page by page, until a page brings no more than the rest. */
  const machinesFrom = (
    page: number,
    before: ReadonlyArray<Machine>,
  ): Effect.Effect<ReadonlyArray<Machine>, Failure.ModuleError> =>
    Effect.flatMap(ask(command("vs", { page, reslen: pageLength }), Machines), ({ vs = [] }) => {
      const fresh = Array.filter(vs, ({ vpsid }) => !Array.some(before, (seen) => seen.vpsid === vpsid));
      const all = [...before, ...fresh];
      return fresh.length < pageLength ? Effect.succeed(all) : machinesFrom(page + 1, all);
    });

  /** The machine of a service, if it still exists. */
  const find = Effect.fn("Virtualizor.find")(function* (account: Panel.Account) {
    const { uid, vpsid } = yield* keptOf(account);
    const found = Array.findFirst(yield* machinesFrom(1, []), (machine) => machine.vpsid === vpsid);
    if (Option.isSome(found) && found.value.uid !== uid) return yield* belongsElsewhere(vpsid);
    return Option.as(found, vpsid);
  });

  /** The machine of a service, which has to exist. */
  const existing = Effect.fn("Virtualizor.existing")(function* (account: Panel.Held) {
    const { uid, vpsid } = yield* keptOf(account);
    const { vps } = yield* ask(command("managevps", { vpsid }), Managed);
    return vps.uid === uid ? vpsid : yield* belongsElsewhere(vpsid);
  });

  /** The machine that an earlier attempt has made for a service. */
  const findMade = Effect.fn("Virtualizor.findMade")(function* (uid: number, hostname: string) {
    const made = Array.filter(
      yield* machinesFrom(1, []),
      (machine) => machine.uid === uid && machine.hostname === hostname,
    );
    if (made.length > 1)
      return yield* Failure.refused(`The user ${uid} has several machines with the host name ${hostname}.`);
    return Option.map(Array.head(made), ({ vpsid }) => vpsid);
  });

  const userWith = (email: string) =>
    Effect.map(ask(command("users", { email }), Users), ({ users = [] }) =>
      Option.map(
        Array.findFirst(users, (user) => String.toLowerCase(user.email) === String.toLowerCase(email)),
        ({ uid }) => uid,
      ),
    );

  const usersOf = ({ owner }: Panel.Account) => ({
    named: userWith(owner.email),
    known: (data: Panel.Account["data"]) => Effect.option(Effect.map(keptOf({ data }), ({ uid }) => uid)),
  });

  /** What an earlier attempt made for a service. */
  const earlier = Effect.fn("Virtualizor.earlier")(function* (account: Panel.Account) {
    const { person } = yield* Panel.personAt(account, usersOf(account));
    if (Option.isNone(person)) return Option.none();
    const uid = person.value;
    return Option.map(yield* findMade(uid, hostNameOf(account)), (vpsid) => ({
      username: "root",
      data: { vpsid: `${vpsid}`, uid: `${uid}` },
    }));
  });

  /** The user of a customer, who is made with their first machine. */
  const userOf = (account: Panel.Account) => {
    const { owner, password } = account;
    return Panel.personFor(account, {
      ...usersOf(account),
      add: Effect.map(
        ask(
          order(
            "adduser",
            {},
            { adduser: 1, newemail: owner.email, newpass: password, priority: 0, fname: owner.name },
          ),
          Added,
        ),
        ({ uid }) => uid,
      ),
    });
  };

  const isRunning = (vpsid: number) =>
    Effect.map(ask(command("vs", { vs_status: vpsid }), Running), ({ status }) => {
      const running = status[`${vpsid}`];
      return running === "1" || running === 1;
    });

  /** Virtualizor documents its power commands for the master server only, which passes them on. */
  const power = (vpsid: number, action: "start" | "stop" | "restart") =>
    Effect.asVoid(ask(command("vs", { action, serid: 0, vpsid }), Schema.Unknown));

  return { ask, earlier, existing, find, findMade, isRunning, power, userOf };
};

export const virtualizor = Panel.make({
  settings: Settings,
  access: ["user"],
  // Users have no name there, only their e-mail address.
  usernameLength: 32,
  oneUser: true,
  options: ["planId", "osId", "serverId", "ips", "cores", "memoryMegabytes", "disk", "traffic"],
  actions: ["start", "shutdown", "reboot", "reinstall"],
  driver: Effect.gen(function* () {
    const http = yield* Http.Http;
    const signing = yield* Effect.context<Digest.Digest | SecureRandom.SecureRandom>();
    return {
      test: (server) =>
        Effect.asVoid(connect(http, signing, server).ask(command("vs", { page: 1, reslen: 1 }), Machines)),
      open: (server, settings: Settings) => {
        const { ask, earlier, existing, find, findMade, isRunning, power, userOf } = connect(http, signing, server);

        const start = Effect.fn("Virtualizor.start")(function* (account: Panel.Account) {
          const vpsid = yield* existing(account);
          if (!(yield* isRunning(vpsid))) yield* power(vpsid, "start");
        });

        return {
          earlier,
          create: Effect.fn("Virtualizor.create")(function* (account) {
            const wanted = yield* settingsFor(account, settings);
            const resources = yield* resourcesOf(account, wanted);
            const uid = yield* userOf(account);
            const hostname = hostNameOf(account);
            const made = yield* findMade(uid, hostname);
            if (Option.isNone(made)) {
              const { ips, osId, planId, serverId } = wanted;
              yield* ask(
                // The node is chosen in the address or in the form, depending on the page of the documentation.
                order(
                  "addvs",
                  { changeserid: serverId },
                  {
                    addvps: 1,
                    serid: serverId,
                    uid,
                    plid: planId,
                    osid: osId,
                    hostname,
                    rootpass: account.password,
                    num_ips: ips,
                    // wsctl sends its own welcome mail.
                    noemail: 1,
                    ...resources,
                  },
                ),
                Schema.Unknown,
              );
            }
            // Virtualizor does not document what it answers, so the new machine is looked up.
            const vpsid = Option.isSome(made)
              ? made.value
              : yield* Effect.flatMap(
                  findMade(uid, hostname),
                  Option.match({
                    onNone: () => Failure.unreachable("Virtualizor does not list the new machine yet."),
                    onSome: Effect.succeed,
                  }),
                );
            return { username: "root", data: { vpsid: `${vpsid}`, uid: `${uid}` } };
          }),
          // There is no place for the reason.
          suspend: (account) =>
            Effect.flatMap(existing(account), (vpsid) => ask(command("vs", { suspend: vpsid }), Schema.Unknown)),
          unsuspend: (account) =>
            Effect.flatMap(existing(account), (vpsid) => ask(command("vs", { unsuspend: vpsid }), Schema.Unknown)),
          terminate: (account) =>
            Effect.flatMap(
              find(account),
              Option.match({
                onNone: () => Effect.void,
                onSome: (vpsid) =>
                  Panel.once(
                    ask(command("vs", { delete: vpsid }), Schema.Unknown),
                    Effect.map(find(account), Option.isNone),
                  ),
              }),
            ),
          // A plan is not given again, as Virtualizor would reset what the request does not repeat.
          change: Effect.fn("Virtualizor.change")(function* (account) {
            const resources = yield* resourcesOf(account, yield* settingsFor(account, settings));
            const vpsid = yield* existing(account);
            if (Array.isReadonlyArrayEmpty(Struct.keys(resources))) return;
            yield* ask(order("editvs", { vpsid }, { vpsid, editvps: 1, ...resources }), Schema.Unknown);
          }),
          usage: Effect.fn("Virtualizor.usage")(function* (account) {
            const vpsid = yield* existing(account);
            const { vps_data: machines = [] } = yield* ask(command("vps_stats", { vpsid }), Statistics);
            const found = Array.findFirst(machines, (machine) => machine.vpsid === vpsid);
            if (Option.isNone(found))
              return yield* Failure.refused("Virtualizor has no statistics of the machine on its active server.");
            const { bandwidth, disk, used_bandwidth, used_disk } = found.value;
            return {
              diskMegabytes: Math.round(used_disk * megabytesPerGigabyte),
              diskLimit: Math.round(disk * megabytesPerGigabyte),
              trafficMegabytes: Math.round(used_bandwidth * megabytesPerGigabyte),
              trafficLimit: bandwidth === 0 ? null : Math.round(bandwidth * megabytesPerGigabyte),
            };
          }),
          act: {
            start,
            // The stop of Virtualizor asks the system of the machine to end.
            shutdown: Effect.fn("Virtualizor.shutdown")(function* (account) {
              const vpsid = yield* existing(account);
              if (yield* isRunning(vpsid)) yield* power(vpsid, "stop");
            }),
            reboot: Effect.fn("Virtualizor.reboot")(function* (account) {
              const vpsid = yield* existing(account);
              yield* (yield* isRunning(vpsid)) ? power(vpsid, "restart") : power(vpsid, "start");
            }),
            /** Installs the system anew, with the password of the service. What was on the disk is lost. */
            reinstall: Effect.fn("Virtualizor.reinstall")(function* (account) {
              const { osId } = yield* settingsFor(account, settings);
              const vpsid = yield* existing(account);
              const { password } = account;
              yield* ask(
                order("rebuild", {}, { reos: 1, vpsid, osid: osId, newpass: password, conf: password }),
                Schema.Unknown,
              );
            }),
          },
        };
      },
    };
  }),
});
