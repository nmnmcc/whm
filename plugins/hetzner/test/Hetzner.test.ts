import { assert, layer } from "@effect/vitest";
import { Domain, type Panel } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Received, services, simulate } from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Layer, Option, Redacted, Schema, String } from "effect";
import { SecureRandom } from "effect/crypto";
import { TestClock } from "effect/testing";

import { hetzner } from "../src/Hetzner.ts";

const { account: shop, server: other } = Panels;

const server: Panel.Server = {
  ...other,
  hostname: Domain.HostName.make("api.hetzner.cloud"),
  username: "",
  secret: Redacted.make("LRK9DAWQ1ZAEFSrCNEEzLCUwhYX1U3g7wMg4dTlkkDC96fyDuyJ39nVbVjCKSDfj"),
};

const fresh: Panel.Account = { ...shop, password: Redacted.make("s3cret&=X0") };
const account: Panel.Account = { ...fresh, data: { id: "42" } };

const settings = { serverType: "cpx22", image: "ubuntu-24.04", location: "nbg1" };

/** What Hetzner answers: a status, and JSON or nothing. */
interface Reply {
  readonly status?: number;
  readonly data: Schema.Json;
}

interface Turn {
  /** The method, and the path after the version of the API with its parameters. */
  readonly request: string;
  readonly body: Schema.Json;
  readonly reply: Reply;
}

const turn = (request: string, reply: Reply, body: Schema.Json = null): Turn => ({ request, body, reply });

const Json = Schema.fromJsonString(Schema.Json);

const heardIn = ({ body, method, url }: Received) =>
  Effect.map(Schema.decodeEffect(Json)(body === "" ? "null" : body), (sent) => ({
    request: `${method} ${String.replace("/v1", "")(url.pathname)}${decodeURIComponent(url.search)}`,
    body: sent,
  }));

const textOf = ({ data, status = 200 }: Reply) =>
  Effect.map(data === null ? Effect.succeed("") : Schema.encodeEffect(Json)(data), (body) => ({ status, body }));

/** Hetzner as it speaks in a conversation, which is an answer to each request in turn. */
const converse = Effect.fnUntraced(function* (conversation: ReadonlyArray<Turn>, chosen: Schema.Json = settings) {
  const replies = (yield* Effect.forEach(conversation, ({ reply }) => textOf(reply)))[Symbol.iterator]();
  const { http, received } = yield* simulate(() => replies.next().value ?? { status: 418, body: "" });
  // Without chance, the salt of a hash is always the same.
  const random = Layer.succeed(
    SecureRandom.SecureRandom,
    SecureRandom.make((size) => new Uint8Array(size)),
  );
  const driver = yield* Effect.provide(hetzner.driver, yield* Layer.build(Layer.mergeAll(services(http), random)));
  return {
    driver,
    hypervisor: yield* driver.open(server, chosen),
    received,
    /** That everything was asked, and nothing else. */
    assertHeard: Effect.gen(function* () {
      const heard = yield* Effect.forEach(yield* received, heardIn);
      assert.deepStrictEqual(
        heard,
        Array.map(conversation, ({ body, request }) => ({ request, body })),
      );
    }),
  };
});

/** A server as the documentation describes it, with the examples that it gives. */
const machine = ({
  labels = { "wsctl-service": shop.id },
  status = "running",
  type = "cpx22",
  isCounted = true,
}: {
  readonly labels?: Readonly<Record<string, string>>;
  readonly status?: string;
  readonly type?: string;
  /** Hetzner has counted the traffic of the machine. */
  readonly isCounted?: boolean;
} = {}): Schema.Json => ({
  id: 42,
  name: "example.com",
  status,
  created: "2016-01-30T23:50:00Z",
  public_net: {
    ipv4: { ip: "1.2.3.4", blocked: false, dns_ptr: "server01.example.com" },
    ipv6: {
      ip: "2001:db8::/64",
      blocked: false,
      dns_ptr: [{ ip: "2001:db8::1", dns_ptr: "server.example.com" }],
    },
  },
  private_net: [],
  server_type: { id: 1, name: type, description: "CPX22", cores: 2, memory: 4, disk: 80 },
  location: { id: 1, name: "nbg1", network_zone: "eu-central" },
  image: null,
  iso: null,
  rescue_enabled: false,
  locked: false,
  backup_window: null,
  outgoing_traffic: isCounted ? 536_870_912 : null,
  ingoing_traffic: isCounted ? 1_073_741_824 : null,
  included_traffic: 21_990_232_555_520,
  protection: { delete: false, rebuild: false },
  labels,
  volumes: [],
  load_balancers: [],
  primary_disk_size: 80,
});

const action = (id: number, command: string, status = "running", error: Schema.Json = null): Schema.Json => ({
  id,
  command,
  status,
  progress: status === "running" ? 0 : 100,
  started: "2016-01-30T23:50:00Z",
  finished: status === "running" ? null : "2016-01-30T23:56:00Z",
  resources: [{ id: 42, type: "server" }],
  error,
});

/** An action that Hetzner has begun, and the question after it, to which it has ended. */
const acting = (request: string, command: string, body: Schema.Json = null) => [
  turn(request, { status: 201, data: { action: action(13, command) } }, body),
  turn("GET /actions/13", { data: { action: action(13, command, "success") } }),
];

const reading = (data = machine()) => turn("GET /servers/42", { data: { server: data } });
const gone = turn("GET /servers/42", {
  status: 404,
  data: { error: { code: "not_found", message: "server with ID '42' not found", details: null } },
});
const lookup = (...servers: ReadonlyArray<Schema.Json>) =>
  turn(`GET /servers?label_selector=wsctl-service==${shop.id}`, {
    data: {
      servers,
      meta: {
        pagination: { page: 1, per_page: 25, previous_page: null, next_page: null, last_page: 1, total_entries: 0 },
      },
    },
  });

/** What cloud-init is told, which sets the password of root. Whoever can read it learns only the hash. */
const userData =
  '#cloud-config\nruncmd:\n- ["sh","-c","printf \'root:%s\\\\n\' \\"$1\\" | chpasswd -e","wsctl",' +
  '"$6$................$eB9WnXPrhSinNLqcZUzb2vGH30av5dtJi1ngcoYmZu4rePl1EDFMXga/gkdtrmYl9l8w4rNaMc9/N6yVIdvVT/"]\n';

const creation = (reply: Reply) =>
  turn("POST /servers", reply, {
    name: "example.com",
    server_type: "cpx22",
    image: "ubuntu-24.04",
    location: "nbg1",
    user_data: userData,
    labels: { "wsctl-service": shop.id },
  });

const made: Reply = {
  status: 201,
  data: {
    server: machine({ status: "initializing" }),
    action: action(1, "create_server"),
    next_actions: [action(13, "start_server")],
    root_password: null,
  },
};

/** An address gets a name. */
const naming = (ip: string, name: string | null) => [
  reading(),
  turn(
    "POST /servers/42/actions/change_dns_ptr",
    { data: { action: action(7, "change_dns_ptr", "success") } },
    { ip, dns_ptr: name },
  ),
];

layer(database())("Hetzner Cloud", (it) => {
  it.effect("lets wsctl in with a token alone, at the address of its API", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([
        turn("GET /servers?per_page=1", { data: { servers: [], meta: { pagination: { page: 1 } } } }),
      ]);
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.url.href, "https://api.hetzner.cloud/v1/servers?per_page=1");
      assert.strictEqual(
        request?.headers["authorization"],
        "Bearer LRK9DAWQ1ZAEFSrCNEEzLCUwhYX1U3g7wMg4dTlkkDC96fyDuyJ39nVbVjCKSDfj",
      );
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect.each([
    [401, "unauthorized", "Refused"],
    [403, "forbidden", "Refused"],
    [429, "rate_limit_exceeded", "Unreachable"],
    [503, "unavailable", "Unreachable"],
  ] as const)("says with status %j that it is not ready", ([status, code, reason]) =>
    Effect.gen(function* () {
      const { driver } = yield* converse([
        turn("GET /servers?per_page=1", { status, data: { error: { code, message: `It is ${code}.` } } }),
      ]);
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason, detail: `It is ${code}.` });
    }),
  );

  it.effect("is not ready if it answers without the error that it documents", () =>
    Effect.gen(function* () {
      const { driver } = yield* converse([turn("GET /servers?per_page=1", { status: 502, data: null })]);
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), {
        reason: "Unreachable",
        detail: "Hetzner answered with status 502.",
      });
    }),
  );
});

layer(database())("A machine of Hetzner Cloud", (it) => {
  it.effect("is made with the label of its service and the password of root from cloud-init, and started", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        lookup(),
        creation(made),
        turn("GET /actions/1", { data: { action: action(1, "create_server", "success") } }),
        turn("GET /actions/13", { data: { action: action(13, "start_server", "success") } }),
      ]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "root", data: { id: "42" }, ip: "1.2.3.4" });
      yield* assertHeard;
    }),
  );

  it.effect("is found if it was made already and the answer got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([lookup(machine())]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "root", data: { id: "42" }, ip: "1.2.3.4" });
      yield* assertHeard;
      const left = yield* converse([lookup(machine()), lookup()]);
      const own = Option.some({ username: "root", data: { id: "42" }, ip: "1.2.3.4" });
      assert.deepStrictEqual(yield* left.hypervisor.earlier(fresh), own);
      assert.deepStrictEqual(yield* left.hypervisor.earlier(fresh), Option.none());
    }),
  );

  it.effect("has what the customer chose, and its user name without a domain", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        lookup(),
        turn(
          "POST /servers",
          { ...made, data: { server: machine(), action: action(1, "create_server", "success"), next_actions: [] } },
          {
            name: "joshop",
            server_type: "cpx32",
            image: "debian-12",
            location: "nbg1",
            user_data: userData,
            labels: { "wsctl-service": shop.id },
          },
        ),
      ]);
      yield* hypervisor.create({ ...fresh, domain: null, options: { serverType: "cpx32", image: "debian-12" } });
      yield* assertHeard;
    }),
  );

  it.effect("lets in the key of whoever ordered it", () =>
    Effect.gen(function* () {
      const sshKey = Domain.SshKey.make(
        "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOGSoZ9yfH3ocwFo+pdEe1YkNDDSP9xn9oGQeLhmWQhH jo@example.com",
      );
      const { hypervisor, received } = yield* converse([lookup(), creation({ status: 409, data: null })]);
      yield* Effect.flip(hypervisor.create({ ...fresh, sshKey }));
      const last = Array.last(yield* received);
      const { user_data: told } = yield* Schema.decodeEffect(
        Schema.fromJsonString(Schema.Struct({ user_data: Schema.String })),
      )(Option.getOrThrow(last).body);
      assert.isTrue(String.startsWith(userData)(told));
      const command = Option.getOrThrow(Array.findFirst(String.split(told, "\n"), String.includes("authorized_keys")));
      const said = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Array(Schema.String)))(
        String.replace(/^- /, "")(command),
      );
      // The key is an argument, which the shell does not read.
      assert.deepStrictEqual(Array.drop(said, 3), ["wsctl", sshKey]);
      assert.notInclude(said[2], sshKey);
    }),
  );

  it.effect("is not made if Hetzner refuses, or the making fails", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        lookup(),
        creation({
          status: 409,
          data: { error: { code: "uniqueness_error", message: "server name is already used", details: {} } },
        }),
        lookup(),
        creation(made),
        turn("GET /actions/1", {
          data: { action: action(1, "create_server", "error", { code: "action_failed", message: "Action failed" }) },
        }),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "server name is already used",
      });
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "Action failed",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is turned off when it is suspended, and on again, once", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        ...acting("POST /servers/42/actions/poweroff", "stop_server"),
        reading(machine({ status: "off" })),
        reading(machine({ status: "off" })),
        ...acting("POST /servers/42/actions/poweron", "start_server"),
        reading(),
      ]);
      yield* hypervisor.suspend(account, "overdue");
      yield* hypervisor.suspend(account, "overdue");
      yield* hypervisor.unsuspend(account);
      yield* hypervisor.unsuspend(account);
      yield* assertHeard;
    }),
  );

  it.effect("is left alone if it does not have the label of the service", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([reading(machine({ labels: { environment: "prod" } }))]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.terminate(account)), {
        reason: "Refused",
        detail: `The machine 42 does not have the label wsctl-service=${shop.id}. It may belong to someone else.`,
      });
      yield* assertHeard;
    }),
  );

  it.effect("must be known and exist to be changed", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([gone]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.suspend(fresh, "overdue")), {
        reason: "Refused",
        detail: "It is not known which machine the service has.",
      });
      assert.deepStrictEqual(yield* failureOf(hypervisor.suspend(account, "overdue")), {
        reason: "Refused",
        detail: "The machine does not exist any more.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is deleted, and then it is gone", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        ...acting("DELETE /servers/42", "delete_server"),
        gone,
      ]);
      yield* hypervisor.terminate(account);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("is deleted if the answer to its deletion got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        turn("DELETE /servers/42", { status: 404, data: { error: { code: "not_found", message: "not found" } } }),
        gone,
      ]);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("keeps its type, named by name or ID, and is shut down to get another one", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        reading(),
        reading(),
        ...acting("POST /servers/42/actions/shutdown", "shutdown_server"),
        reading(machine({ status: "off" })),
        ...acting("POST /servers/42/actions/change_type", "change_server_type", {
          server_type: "cpx32",
          upgrade_disk: true,
        }),
      ]);
      yield* hypervisor.change(account);
      yield* hypervisor.change({ ...account, options: { serverType: "1" } });
      yield* hypervisor.change({ ...account, options: { serverType: "cpx32" } });
      yield* assertHeard;
    }),
  );

  it.effect("gets a new password of root that Hetzner chooses while it runs, once the action has succeeded", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        turn("POST /servers/42/actions/reset_password", {
          status: 201,
          data: { root_password: "zCWbFhnu950dUTko5f40", action: action(13, "reset_password") },
        }),
        turn("GET /actions/13", { data: { action: action(13, "reset_password", "success") } }),
        reading(),
        turn("POST /servers/42/actions/reset_password", {
          status: 201,
          data: { root_password: "zCWbFhnu950dUTko5f40", action: action(13, "reset_password") },
        }),
        turn("GET /actions/13", {
          data: { action: action(13, "reset_password", "error", { code: "action_failed", message: "Action failed" }) },
        }),
        reading(machine({ status: "off" })),
      ]);
      const renew = hypervisor.newPassword ?? (() => Effect.die("Hetzner chooses passwords."));
      assert.strictEqual(Redacted.value(yield* renew(account)), "zCWbFhnu950dUTko5f40");
      assert.deepStrictEqual(yield* failureOf(renew(account)), { reason: "Refused", detail: "Action failed" });
      assert.deepStrictEqual(yield* failureOf(renew(account)), {
        reason: "Refused",
        detail: "Hetzner makes a new password only while the machine runs.",
      });
      assert.isUndefined(hypervisor.setPassword);
      assert.isUndefined(hypervisor.login);
      yield* assertHeard;
    }),
  );

  it.effect("tells the traffic of the current billing period in megabytes, but not how full the disk is", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([reading(), reading(machine({ isCounted: false }))]);
      const usage = hypervisor.usage ?? (() => Effect.die("Hetzner tells what is used."));
      assert.deepStrictEqual(yield* usage(account), {
        diskMegabytes: null,
        diskLimit: null,
        trafficMegabytes: 1536,
        trafficLimit: null,
      });
      assert.deepStrictEqual(yield* failureOf(usage(account)), {
        reason: "Unreachable",
        detail: "Hetzner does not tell yet what the machine uses.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("tells what the machine does, for which Hetzner counts each processor for itself", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-01-30T12:00:00Z")));
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        turn("GET /servers/42/metrics?type=cpu&start=2026-01-30T11:55:00.000Z&end=2026-01-30T12:00:00.000Z", {
          data: {
            metrics: {
              start: "2026-01-30T11:55:00+00:00",
              end: "2026-01-30T12:00:00+00:00",
              step: 60,
              time_series: {
                cpu: {
                  values: [
                    [1_769_774_100, "150.5"],
                    [1_769_774_160, "50"],
                  ],
                },
              },
            },
          },
        }),
        reading(machine({ status: "off" })),
      ]);
      const doing = hypervisor.machine ?? (() => Effect.die("Hetzner tells what a machine does."));
      const running = {
        isRunning: true,
        cores: 2,
        load: 0.25,
        memoryMegabytes: null,
        memoryLimit: 4096,
        diskMegabytes: null,
        diskLimit: 81_920,
        addresses: [
          { address: "1.2.3.4", reverse: Domain.HostName.make("server01.example.com") },
          { address: "2001:db8::/64", reverse: null },
          { address: "2001:db8::1", reverse: Domain.HostName.make("server.example.com") },
        ],
      };
      assert.deepStrictEqual(yield* doing(account), running);
      assert.deepStrictEqual(yield* doing(account), { ...running, isRunning: false, load: null });
      yield* assertHeard;
    }),
  );

  it.effect("has its addresses lead back to a name, and again to that of Hetzner without one", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        ...naming("1.2.3.4", "mail.example.com"),
        ...naming("2001:db8::1", null),
      ]);
      const name = hypervisor.nameAddress ?? (() => Effect.die("Hetzner gives names to addresses."));
      yield* name(account, "1.2.3.4", Domain.HostName.make("mail.example.com"));
      yield* name(account, "2001:db8::1", null);
      yield* assertHeard;
    }),
  );

  it.effect("waits for Hetzner while another action runs", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(machine({ status: "off" })),
        turn("POST /servers/42/actions/poweron", {
          status: 423,
          data: { error: { code: "locked", message: "server is locked" } },
        }),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.unsuspend(account)), {
        reason: "Unreachable",
        detail: "server is locked",
      });
      yield* assertHeard;
    }),
  );
});

/** Does what the driver offers for machines, which it must offer. */
const doing = (hypervisor: Panel.Panel, wanted: Panel.MachineAction) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(hypervisor.act?.[wanted])), (run) => run(account));

layer(database())("What can be done to a machine of Hetzner Cloud", (it) => {
  const off = machine({ status: "off" });

  it.effect("starts it, if it is off", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(off),
        ...acting("POST /servers/42/actions/poweron", "start_server"),
        reading(),
      ]);
      yield* doing(hypervisor, "start");
      yield* doing(hypervisor, "start");
      yield* assertHeard;
    }),
  );

  it.effect("shuts it down by asking its system, and only if it runs", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        ...acting("POST /servers/42/actions/shutdown", "shutdown_server"),
        reading(off),
      ]);
      yield* doing(hypervisor, "shutdown");
      yield* doing(hypervisor, "shutdown");
      yield* assertHeard;
    }),
  );

  it.effect("restarts it, or starts it if it is off", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        ...acting("POST /servers/42/actions/reboot", "reboot_server"),
        reading(off),
        ...acting("POST /servers/42/actions/poweron", "start_server"),
      ]);
      yield* doing(hypervisor, "reboot");
      yield* doing(hypervisor, "reboot");
      yield* assertHeard;
    }),
  );

  it.effect("installs the image of the product anew, with the password of the service", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        reading(),
        turn(
          "POST /servers/42/actions/rebuild",
          { status: 201, data: { action: action(13, "rebuild_server"), root_password: null } },
          { image: "ubuntu-24.04", user_data: userData },
        ),
        turn("GET /actions/13", { data: { action: action(13, "rebuild_server", "success") } }),
      ]);
      yield* doing(hypervisor, "reinstall");
      yield* assertHeard;
    }),
  );
});
