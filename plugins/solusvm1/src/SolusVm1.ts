/**
 * Virtual servers of SolusVM 1, through its API for administrators. The user
 * name of the server is the ID of an API pair, and the secret is its key.
 * SolusVM lets a pair in only from the addresses that it was made for.
 *
 * SolusVM answers with status 200 also when it refuses, says so in `status`,
 * and what is wrong in `statusmsg`.
 *
 * Each service has a client of its own there, with the user name and the
 * password of the service, who signs in to the panel of SolusVM to see the
 * machine. The client is deleted with the machine. If the answer to the
 * creation of a machine got lost, the machine is the one of that client, which
 * nobody else has. After that, it is the one whose ID wsctl keeps, as long as
 * it belongs to the same client.
 *
 * Only what the documentation explains is used. A plan is changed by its name,
 * and what a machine uses is not read, as its units are not documented.
 */
import { Domain, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Record, Schema, String, Struct, SchemaIssue } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

const Whole = Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));

const Settings = Schema.Struct({
  /** The kind of machines. The node, the plan and the template are of the same kind. */
  virtualization: Setting.Choice(["openvz", "xen", "xen hvm", "kvm"]),
  /** The node where machines are made, by its name, or else a group of nodes, of which SolusVM chooses one. */
  node: Setting.OptionalLine,
  nodeGroup: Setting.optional(Whole),
  /** SolusVM knows plans by their names. */
  planName: Setting.Line,
  /** The file name of the template, without its extension. */
  osTemplate: Setting.Line,
  /** How many IPv4 addresses a machine gets. */
  ips: Whole,
}).check(
  Schema.makeFilter(
    ({ node, nodeGroup }) =>
      node !== "" || nodeGroup !== null || { path: ["node"], issue: new SchemaIssue.MissingKey(undefined) },
    { expected: "a node or a group of nodes", problem: { _tag: "Missing" } },
  ),
);

/** An ID, which SolusVM writes as a text. */
const Id = Schema.Union([Schema.Int, Schema.FiniteFromString.check(Schema.isInt())]);

/** Whether SolusVM did what it was asked. */
const Verdict = Schema.Struct({ status: Schema.Literals(["success", "error"]), statusmsg: Schema.String });

const Clients = Schema.Struct({
  clients: Schema.Array(Schema.Struct({ id: Id, username: Schema.String, email: Schema.String })),
});

/** The IDs of the nodes of one kind of virtualization, separated by commas. */
const Nodes = Schema.Struct({ nodes: Schema.String });
const Hosted = Schema.Struct({ virtualservers: Schema.Array(Schema.Struct({ vserverid: Id, clientid: Id })) });

const Created = Schema.Struct({ vserverid: Id });
const Info = Schema.Struct({ clientid: Id });
const Status = Schema.Struct({ statusmsg: Schema.Literals(["online", "offline", "disabled"]) });

/** What wsctl keeps of a machine. */
const Kept = Schema.Struct({
  vserverid: Schema.FiniteFromString.check(Schema.isInt()),
  clientid: Schema.FiniteFromString.check(Schema.isInt()),
});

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

const hostNameOf = ({ domain, username }: Panel.Account): string => domain ?? username;

/** Whether a client is that of a service. One of the same name may be someone else. */
const isOf =
  ({ owner }: Panel.Account) =>
  ({ email }: { readonly email: string }): boolean =>
    String.toLowerCase(email) === String.toLowerCase(owner.email);

const keptOf = ({ data }: Panel.Account) =>
  Schema.decodeUnknownEffect(Kept)(data).pipe(
    Effect.catchTag("SchemaError", () => Failure.refused("It is not known which machine the service has.")),
  );

type Parameters = Readonly<Record<string, UrlParams.Coercible>>;

const connect = (http: Http.Http["Service"], server: Panel.Reached) => {
  const { base, client } = Panel.endpoint(http, server);

  const ask = Effect.fn("SolusVm1.ask")(function* <A>(
    action: string,
    parameters: Parameters,
    data: Schema.Codec<A, unknown>,
  ) {
    const answer = yield* Http.exchange(
      client,
      HttpClientRequest.post(`${base}/api/admin/command.php`).pipe(
        HttpClientRequest.bodyUrlParams({
          id: server.username,
          key: server.secret,
          action,
          rdtype: "json",
          ...parameters,
        }),
      ),
    );
    if (!Http.isSuccess(answer)) return yield* Failure.unreachable(`SolusVM answered with status ${answer.status}.`);
    const { status, statusmsg } = yield* Http.json(Verdict)(answer);
    if (status === "error") return yield* Failure.refused(statusmsg);
    return yield* Http.json(data)(answer);
  });

  /** Asks SolusVM to do something, which it confirms in words alone. */
  const order = (action: string, parameters: Parameters) => Effect.asVoid(ask(action, parameters, Schema.Unknown));

  const clientNamed = (username: string) =>
    Effect.map(ask("client-list", {}, Clients), ({ clients }) =>
      Array.findFirst(clients, (found) => found.username === username),
    );

  /** The machine of a service, which has to exist and belong to its client. */
  const existing = Effect.fn("SolusVm1.existing")(function* (account: Panel.Account) {
    const { clientid, vserverid } = yield* keptOf(account);
    const info = yield* ask("vserver-info", { vserverid }, Info);
    return info.clientid === clientid
      ? vserverid
      : yield* Failure.refused(`The machine ${vserverid} belongs to another client of SolusVM.`);
  });

  /**
   * Whether a machine is still there. SolusVM does not document how it says
   * that it is not, so any refusal says so, as long as it lets wsctl in at all.
   */
  const isThere = (vserverid: number) =>
    ask("vserver-checkexists", { vserverid }, Schema.Unknown).pipe(
      Effect.as(true),
      Effect.catchIf(Failure.isRefusal, () => Effect.as(order("listnodegroups", {}), false)),
    );

  /** The machine that an earlier attempt made for a client, on a node of the kind of virtualization of the product. */
  const findMade = Effect.fn("SolusVm1.findMade")(function* (clientid: number, { virtualization }: Settings) {
    const { nodes } = yield* ask("node-idlist", { type: virtualization }, Nodes);
    const hosted = yield* Effect.forEach(
      Array.filter(Array.map(String.split(nodes, ","), String.trim), String.isNonEmpty),
      (nodeid) => ask("node-virtualservers", { nodeid }, Hosted),
    );
    const made = Array.filter(
      Array.flatMap(hosted, ({ virtualservers }) => virtualservers),
      (machine) => machine.clientid === clientid,
    );
    if (made.length > 1) return yield* Failure.refused(`The client ${clientid} of SolusVM has several machines.`);
    return Option.map(Array.head(made), ({ vserverid }) => vserverid);
  });

  /** What an earlier attempt made for a service. */
  const earlier = Effect.fn("SolusVm1.earlier")(function* (account: Panel.Account, settings: Settings) {
    const { username } = account;
    const own = Option.filter(yield* clientNamed(username), isOf(account));
    if (Option.isNone(own)) return Option.none();
    const { id } = own.value;
    return Option.map(yield* findMade(id, settings), (vserverid) => ({
      username,
      data: { vserverid: `${vserverid}`, clientid: `${id}` },
    }));
  });

  /**
   * The machine that an earlier attempt made for a service, if the client of
   * the service is there already. Otherwise the client is made.
   */
  const begin = Effect.fn("SolusVm1.begin")(function* (account: Panel.Account, settings: Settings) {
    const { owner, password, username } = account;
    const found = yield* clientNamed(username);
    if (Option.isSome(found)) {
      return isOf(account)(found.value)
        ? yield* findMade(found.value.id, settings)
        : yield* Failure.refused(`The client ${username} of SolusVM belongs to someone else.`);
    }
    // SolusVM wants a name in two parts. A person with one name has it in both.
    const { familyName, givenName } = Domain.namesOf(owner.name, owner.country ?? "");
    yield* order("client-create", {
      username,
      password,
      email: owner.email,
      firstname: givenName,
      lastname: String.isEmpty(familyName) ? givenName : familyName,
      company: owner.company,
    });
    return Option.none<number>();
  });

  const statusOf = (vserverid: number) =>
    Effect.map(ask("vserver-status", { vserverid }, Status), ({ statusmsg }) => statusmsg);

  return { ask, begin, earlier, existing, isThere, order, statusOf };
};

export const solusvm1 = Panel.make({
  settings: Settings,
  access: ["user"],
  port: 5656,
  // SolusVM does not document how long the name of a client may be.
  usernameLength: 16,
  options: ["planName", "osTemplate"],
  systems: ["osTemplate"],
  actions: ["start", "shutdown", "reboot", "reinstall"],
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) => connect(http, server).order("listnodegroups", {}),
    open: (server, settings) => {
      const { ask, begin, earlier, existing, isThere, order, statusOf } = connect(http, server);
      return {
        earlier: (account) => Effect.flatMap(settingsFor(account, settings), (wanted) => earlier(account, wanted)),
        create: Effect.fn("SolusVm1.create")(function* (account) {
          const wanted = yield* settingsFor(account, settings);
          const made = yield* begin(account, wanted);
          const { ips, node, nodeGroup, osTemplate, planName, virtualization } = wanted;
          const vserverid = Option.isSome(made)
            ? made.value
            : (yield* ask(
                "vserver-create",
                {
                  type: virtualization,
                  ...(node === "" ? {} : { node }),
                  ...(nodeGroup === null ? {} : { nodegroup: nodeGroup }),
                  hostname: hostNameOf(account),
                  password: account.password,
                  username: account.username,
                  plan: planName,
                  template: osTemplate,
                  ips,
                },
                Created,
              )).vserverid;
          const { clientid } = yield* ask("vserver-info", { vserverid }, Info);
          return { username: account.username, data: { vserverid: `${vserverid}`, clientid: `${clientid}` } };
        }),
        // There is no place for the reason.
        suspend: (account) => Effect.flatMap(existing(account), (vserverid) => order("vserver-suspend", { vserverid })),
        unsuspend: (account) =>
          Effect.flatMap(existing(account), (vserverid) => order("vserver-unsuspend", { vserverid })),
        terminate: Effect.fn("SolusVm1.terminate")(function* (account) {
          const { vserverid } = yield* keptOf(account);
          if (!(yield* isThere(vserverid))) return;
          yield* existing(account);
          yield* Panel.once(
            order("vserver-terminate", { vserverid, deleteclient: true }),
            Effect.map(isThere(vserverid), (there) => !there),
          );
        }),
        // The disk changes with the plan, as the rest of the machine does.
        change: Effect.fn("SolusVm1.change")(function* (account) {
          const { planName } = yield* settingsFor(account, settings);
          const vserverid = yield* existing(account);
          yield* order("vserver-change", { vserverid, plan: planName, changehdd: true });
        }),
        // The client signs in to SolusVM with the same password.
        setPassword: Effect.fn("SolusVm1.setPassword")(function* (account) {
          const { password, username } = account;
          const vserverid = yield* existing(account);
          yield* order("vserver-rootpassword", { vserverid, rootpassword: password });
          yield* order("client-updatepassword", { username, password });
        }),
        act: {
          start: Effect.fn("SolusVm1.start")(function* (account) {
            const vserverid = yield* existing(account);
            if ((yield* statusOf(vserverid)) !== "online") yield* order("vserver-boot", { vserverid });
          }),
          shutdown: Effect.fn("SolusVm1.shutdown")(function* (account) {
            const vserverid = yield* existing(account);
            if ((yield* statusOf(vserverid)) === "online") yield* order("vserver-shutdown", { vserverid });
          }),
          reboot: Effect.fn("SolusVm1.reboot")(function* (account) {
            const vserverid = yield* existing(account);
            const action = (yield* statusOf(vserverid)) === "online" ? "vserver-reboot" : "vserver-boot";
            yield* order(action, { vserverid });
          }),
          /** Installs the template anew. What was on the disk is lost, and SolusVM takes no password for it. */
          reinstall: Effect.fn("SolusVm1.reinstall")(function* (account) {
            const { osTemplate } = yield* settingsFor(account, settings);
            const vserverid = yield* existing(account);
            yield* order("vserver-rebuild", { vserverid, template: osTemplate });
          }),
        },
      };
    },
  })),
});
