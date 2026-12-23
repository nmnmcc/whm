import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Redacted, Schema } from "effect";

import type { MachineAction } from "#domain/Modules";
import { HostName } from "#domain/Text";
import type { Account, Panel, Server } from "#server/modules/Panel";
import { pterodactyl } from "#server/modules/panels/Pterodactyl";

import { type Received, simulate } from "../../support/http.ts";
import {
  account as shop,
  addressTaken,
  failureOf,
  givePassword,
  server as other,
  unproven,
} from "../../support/panels.ts";

const server: Server = {
  ...other,
  hostname: HostName.make("pterodactyl.example.net"),
  username: "",
  secret: Redacted.make("ptlc_YOUR_API_KEY"),
};

const account: Account = {
  ...shop,
  owner: { ...shop.owner, name: "Jo Example" },
  password: Redacted.make("s3cret&=X0"),
};

const settings = {
  eggId: 1,
  dockerImage: "quay.io/pterodactyl/core:java",
  startup: "java -Xms128M -Xmx128M -jar server.jar",
  environment: '{"BUNGEE_VERSION": "latest", "SERVER_JARFILE": "server.jar"}',
  locationId: 3,
  memoryMegabytes: 128,
  swapMegabytes: 0,
  diskMegabytes: 512,
  cpuPercent: 100,
  io: 500,
  databases: 5,
  allocations: 0,
  backups: 1,
};

/** What Pterodactyl answers: a status, and JSON or nothing. */
interface Reply {
  readonly status?: number;
  readonly data: Schema.Json;
}

interface Turn {
  /** The method, and the path with its parameters. */
  readonly request: string;
  readonly body: Schema.Json;
  readonly reply: Reply;
}

const turn = (request: string, reply: Reply, body: Schema.Json = null): Turn => ({ request, body, reply });

const Json = Schema.fromJsonString(Schema.Json);

const heardIn = ({ body, method, url }: Received) =>
  Effect.map(Schema.decodeEffect(Json)(body === "" ? "null" : body), (sent) => ({
    request: `${method} ${url.pathname}${decodeURIComponent(url.search)}`,
    body: sent,
  }));

const textOf = ({ data, status = 200 }: Reply) =>
  Effect.map(data === null ? Effect.succeed("") : Schema.encodeEffect(Json)(data), (body) => ({ status, body }));

/** Pterodactyl as it speaks in a conversation, which is an answer to each request in turn. */
const converse = Effect.fnUntraced(function* (conversation: ReadonlyArray<Turn>, chosen: Schema.Json = settings) {
  const replies = (yield* Effect.forEach(conversation, ({ reply }) => textOf(reply)))[Symbol.iterator]();
  const { http, received } = yield* simulate(() => replies.next().value ?? { status: 418, body: "" });
  const driver = yield* Effect.provide(pterodactyl, yield* Layer.build(http));
  return {
    driver,
    panel: yield* driver.open(server, chosen),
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

/** A user as the documentation of 1.x shows one. */
const user = (username = "exampleuser"): Schema.Json => ({
  object: "user",
  attributes: {
    id: 9,
    external_id: null,
    uuid: "dac03ece-fd51-4e4b-bd4f-a79e3b2794f9",
    username,
    email: "jo@example.org",
    first_name: "Example",
    last_name: "User",
    language: "en",
    root_admin: false,
    "2fa": false,
    created_at: "2020-10-29T01:25:12+00:00",
    updated_at: "2020-10-29T01:25:12+00:00",
  },
});

const machine = (suspended = false): Schema.Json => ({
  object: "server",
  attributes: {
    id: 5,
    external_id: shop.id,
    uuid: "1a7ce997-259b-452e-8b4e-cecc464142ca",
    identifier: "1a7ce997",
    name: "example.com",
    description: "",
    status: null,
    suspended,
    limits: { memory: 128, swap: 0, disk: 512, io: 500, cpu: 100, threads: null, oom_disabled: true },
    feature_limits: { databases: 5, allocations: 0, backups: 1 },
    user: 9,
    node: 1,
    allocation: 17,
    egg: 1,
    container: {
      startup_command: "java -Xms128M -Xmx128M -jar server.jar",
      image: "quay.io/pterodactyl/core:java",
      installed: 1,
      environment: { SERVER_JARFILE: "server.jar" },
    },
    updated_at: "2020-10-29T01:25:12+00:00",
    created_at: "2020-10-29T01:25:12+00:00",
  },
});

/** Pterodactyl answers with 204, which a simulated answer cannot give, as it always has a body. */
const done: Reply = { data: null };

const errors = (status: number, detail: string): Reply => ({
  status,
  data: { errors: [{ code: "DisplayException", status: `${status}`, detail }] },
});

const external = `GET /api/application/servers/external/${shop.id}`;
const reading = (data = machine()) => turn(external, { data });
const gone = turn(external, errors(404, "The requested resource could not be found on the server."));
const users = (...found: ReadonlyArray<Schema.Json>) =>
  turn("GET /api/application/users?filter[email]=jo@example.org", {
    data: { object: "list", data: found, meta: { pagination: { total: found.length, count: found.length } } },
  });

const creation = (reply: Reply, wanted: Partial<typeof settings> = {}) => {
  const { cpuPercent, databases, diskMegabytes, io, memoryMegabytes, swapMegabytes, ...rest } = {
    ...settings,
    ...wanted,
  };
  return turn("POST /api/application/servers", reply, {
    external_id: shop.id,
    name: "example.com",
    user: 9,
    egg: rest.eggId,
    docker_image: rest.dockerImage,
    startup: rest.startup,
    environment: { BUNGEE_VERSION: "latest", SERVER_JARFILE: "server.jar" },
    limits: { memory: memoryMegabytes, swap: swapMegabytes, disk: diskMegabytes, io, cpu: cpuPercent },
    feature_limits: { databases, allocations: rest.allocations, backups: rest.backups },
    deploy: { locations: [3], dedicated_ip: false, port_range: [] },
    start_on_completion: true,
  });
};

describe("Pterodactyl", () => {
  it.effect("lets wsctl in with a key alone", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([
        turn("GET /api/application/locations", { data: { object: "list", data: [] } }),
      ]);
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.url.href, "https://pterodactyl.example.net/api/application/locations");
      assert.strictEqual(request?.headers["authorization"], "Bearer ptlc_YOUR_API_KEY");
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect.each([
    [401, "Refused", "Unauthenticated."],
    [403, "Refused", "This action is unauthorized."],
    [504, "Unreachable", "Wings could not be reached."],
  ] as const)("says with status %j that it is not ready", ([status, reason, detail]) =>
    Effect.gen(function* () {
      const { driver } = yield* converse([turn("GET /api/application/locations", errors(status, detail))]);
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason, detail });
    }),
  );
});

describe("A server of Pterodactyl", () => {
  it.effect("is made for the user of its owner's e-mail address, with the ID of its service", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([gone, users(user()), creation({ status: 201, data: machine() })]);
      assert.deepStrictEqual(yield* panel.create(account), { username: "exampleuser", data: { userId: "9" } });
      yield* assertHeard;
    }),
  );

  it.effect("makes the user with the first server of a customer, or finds the one that an earlier attempt made", () =>
    Effect.gen(function* () {
      const making = {
        email: "jo@example.org",
        username: "joshop",
        first_name: "Jo",
        last_name: "Example",
        password: "s3cret&=X0",
      };
      const { assertHeard, panel } = yield* converse([
        gone,
        users(),
        turn("POST /api/application/users", { status: 201, data: user("joshop") }, making),
        creation({ status: 201, data: machine() }),
        gone,
        users(),
        turn("POST /api/application/users", errors(422, "The email has already been taken."), making),
        users(user("joshop")),
        creation({ status: 201, data: machine() }),
      ]);
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: { userId: "9" } });
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: { userId: "9" } });
      yield* assertHeard;
    }),
  );

  it.effect(
    "goes to the user of the other servers of a customer, and to no other whose address may be a stranger's",
    () =>
      Effect.gen(function* () {
        const { assertHeard, panel } = yield* converse([
          gone,
          users(user("admin")),
          gone,
          users(user("admin")),
          turn("GET /api/application/users/8", errors(404, "The requested resource could not be found on the server.")),
          turn("GET /api/application/users/9", { data: user("joshop") }),
          creation({ status: 201, data: machine() }),
        ]);
        assert.deepStrictEqual(yield* failureOf(panel.create(unproven(account))), addressTaken);
        assert.deepStrictEqual(yield* panel.create(unproven(account, [{}, { userId: "8" }, { userId: "9" }])), {
          username: "joshop",
          data: { userId: "9" },
        });
        yield* assertHeard;
      }),
  );

  it.effect("is found if it was made already and the answer got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("GET /api/application/users/9", { data: user() }),
        gone,
        users(user()),
        creation(errors(422, "The external id has already been taken.")),
        reading(),
      ]);
      assert.deepStrictEqual(yield* panel.create(account), { username: "exampleuser", data: { userId: "9" } });
      assert.deepStrictEqual(yield* panel.create(account), { username: "exampleuser", data: { userId: "9" } });
      yield* assertHeard;
      const left = yield* converse([reading(), gone]);
      const own = Option.some({ username: "joshop", data: { userId: "9" } });
      assert.deepStrictEqual(yield* left.panel.earlier(account), own);
      assert.deepStrictEqual(yield* left.panel.earlier(account), Option.none());
    }),
  );

  it.effect("has what the customer chose", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        gone,
        users(user()),
        creation({ status: 201, data: machine() }, { memoryMegabytes: 2048, diskMegabytes: 0, eggId: 4 }),
      ]);
      yield* panel.create({ ...account, options: { memoryMegabytes: "2048", diskMegabytes: "0", eggId: "4" } });
      yield* assertHeard;
    }),
  );

  it.effect("is not made with options or variables that do not fit, nor where Pterodactyl refuses", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse(
        [gone, users(user()), creation(errors(400, "No viable node was found.")), gone],
        settings,
      );
      assert.strictEqual((yield* failureOf(panel.create({ ...account, options: { io: "5" } }))).reason, "Refused");
      assert.deepStrictEqual(yield* failureOf(panel.create(account)), {
        reason: "Refused",
        detail: "No viable node was found.",
      });
      yield* assertHeard;
      const { panel: broken } = yield* converse([], { ...settings, environment: "SERVER_JARFILE=server.jar" });
      assert.deepStrictEqual(yield* failureOf(broken.create(account)), {
        reason: "Refused",
        detail: "The variables of the product are not a JSON object.",
      });
    }),
  );

  it.effect("is suspended and unsuspended, once", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("POST /api/application/servers/5/suspend", done),
        reading(machine(true)),
        reading(machine(true)),
        turn("POST /api/application/servers/5/unsuspend", done),
        reading(),
      ]);
      yield* panel.suspend(account, "overdue");
      yield* panel.suspend(account, "overdue");
      yield* panel.unsuspend(account);
      yield* panel.unsuspend(account);
      yield* assertHeard;
    }),
  );

  it.effect("must exist to be changed", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([gone]);
      assert.deepStrictEqual(yield* failureOf(panel.suspend(account, "overdue")), {
        reason: "Refused",
        detail: "The server does not exist any more.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is deleted, and then it is gone, while its user stays", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("DELETE /api/application/servers/5", done),
        gone,
      ]);
      yield* panel.terminate(account);
      yield* panel.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("is deleted if the answer to its deletion got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("DELETE /api/application/servers/5", errors(404, "The requested resource could not be found.")),
        gone,
      ]);
      yield* panel.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("gets the limits of the product and the options, with its first allocation", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn(
          "PATCH /api/application/servers/5/build",
          { data: machine() },
          {
            allocation: 17,
            limits: { memory: 1024, swap: -1, disk: 512, io: 500, cpu: 200 },
            feature_limits: { databases: 5, allocations: 2, backups: 1 },
          },
        ),
      ]);
      yield* panel.change({
        ...account,
        options: { memoryMegabytes: "1024", swapMegabytes: "-1", cpuPercent: "200", allocations: "2" },
      });
      yield* assertHeard;
    }),
  );

  it.effect("gets a new password for its user, who keeps the rest", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("GET /api/application/users/9", { data: user() }),
        turn(
          "PATCH /api/application/users/9",
          { data: user() },
          {
            email: "jo@example.org",
            username: "exampleuser",
            first_name: "Example",
            last_name: "User",
            password: "s3cret&=X0",
          },
        ),
      ]);
      yield* givePassword(panel, account);
      assert.isUndefined(panel.login);
      yield* assertHeard;
    }),
  );

  it.effect("tells how full its disk is, in megabytes", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("GET /api/client/servers/1a7ce997/resources", {
          data: {
            object: "stats",
            attributes: {
              current_state: "starting",
              is_suspended: false,
              resources: {
                memory_bytes: 588_701_696,
                cpu_absolute: 0,
                disk_bytes: 130_156_361,
                network_rx_bytes: 694_220,
                network_tx_bytes: 337_090,
              },
            },
          },
        }),
      ]);
      const usage = panel.usage ?? (() => Effect.die("Pterodactyl tells what is used."));
      assert.deepStrictEqual(yield* usage(account), {
        diskMegabytes: 124,
        diskLimit: 512,
        trafficMegabytes: null,
        trafficLimit: null,
      });
      yield* assertHeard;
    }),
  );
});

/** Does what the driver offers for servers, which it must offer. */
const doing = (panel: Panel, wanted: MachineAction) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(panel.act?.[wanted])), (run) => run(account));

describe("What can be done to a server of Pterodactyl", () => {
  it.effect.each([
    ["start", "start"],
    ["shutdown", "stop"],
    ["reboot", "restart"],
  ] as const)("%s sends a signal through the Client API", ([wanted, signal]) =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("POST /api/client/servers/1a7ce997/power", done, { signal }),
      ]);
      yield* doing(panel, wanted);
      yield* assertHeard;
    }),
  );

  it.effect("is refused where the key opens only the Application API", () =>
    Effect.gen(function* () {
      const { panel } = yield* converse([
        reading(),
        turn("POST /api/client/servers/1a7ce997/power", errors(403, "This action is unauthorized.")),
      ]);
      assert.deepStrictEqual(yield* failureOf(doing(panel, "start")), {
        reason: "Refused",
        detail: "This action is unauthorized.",
      });
    }),
  );

  it.effect("reinstalls it", () =>
    Effect.gen(function* () {
      const { assertHeard, panel } = yield* converse([
        reading(),
        turn("POST /api/application/servers/5/reinstall", done),
      ]);
      yield* doing(panel, "reinstall");
      yield* assertHeard;
    }),
  );
});
