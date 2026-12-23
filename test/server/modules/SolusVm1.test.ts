import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Record, Redacted, type Schema, Struct } from "effect";

import type { MachineAction } from "#domain/Modules";
import type { Account, Panel, Server } from "#server/modules/Panel";
import { solusvm1 } from "#server/modules/panels/SolusVm1";

import { type Received, type Reply, simulate } from "../../support/http.ts";
import { failureOf, server as other, account as shop } from "../../support/panels.ts";

const server: Server = { ...other, username: "Zq8Y2Kx1mPw4", secret: Redacted.make("k3y&9Lm2") };

const fresh: Account = { ...shop, owner: { ...shop.owner, name: "Jo Doe" }, password: Redacted.make("s3cret&=x0") };
const account: Account = { ...fresh, data: { vserverid: "412", clientid: "65" } };

const settings = {
  virtualization: "kvm",
  node: "",
  nodeGroup: 1,
  planName: "kvm-small",
  osTemplate: "centos-6.0-x86_64",
  ips: 1,
};

interface Turn {
  readonly action: string;
  /** What the form says besides the action and the credentials. */
  readonly form: Readonly<Record<string, string>>;
  readonly reply: Reply;
}

const credentials = ["action", "id", "key", "rdtype"];

const turn = (action: string, form: Turn["form"], reply: Reply): Turn => ({ action, form, reply });

const success = (more = ""): Reply => ({ body: `{"status":"success","statusmsg":""${more}}` });
const said = (statusmsg: string): Reply => ({ body: `{"status":"success","statusmsg":"${statusmsg}"}` });
const failed = (statusmsg: string): Reply => ({ body: `{"status":"error","statusmsg":"${statusmsg}"}` });

const heardIn = ({ body }: Received): Omit<Turn, "reply"> => {
  const form = new URLSearchParams(body);
  return {
    action: form.get("action") ?? "",
    form: Record.fromEntries(Array.filter([...form], ([name]) => !Array.contains(credentials, name))),
  };
};

/** SolusVM as it speaks in a conversation, which is an answer to each request in turn. */
const converse = Effect.fnUntraced(function* (conversation: ReadonlyArray<Turn>, chosen: Schema.Json = settings) {
  const replies = conversation[Symbol.iterator]();
  const { http, received } = yield* simulate(() => replies.next().value?.reply ?? { status: 404, body: "" });
  const driver = yield* Effect.provide(solusvm1, yield* Layer.build(http));
  return {
    driver,
    hypervisor: yield* driver.open(server, chosen),
    received,
    /** That everything was asked, and nothing else. */
    assertHeard: Effect.map(received, (requests) =>
      assert.deepStrictEqual(Array.map(requests, heardIn), Array.map(conversation, Struct.omit(["reply"]))),
    ),
  };
});

const groups = turn("listnodegroups", {}, success(',"nodegroups":"0|--none--,1|nodegroup1,2|nodegroup2"'));

const clients = (email = "jo@example.org") =>
  turn(
    "client-list",
    {},
    success(
      `,"clients":[{"id":"1","username":"vps123","email":"vps123@example.net","firstname":"Phillip","lastname":"Sith","company":"slbs.com","level":"Client","status":"Active","created":"2010-08-18","lastlogin":"2013-04-08"},{"id":"65","username":"joshop","email":"${email}","firstname":"Jo","lastname":"Doe","company":"","level":"Client","status":"Active","created":"2026-12-01","lastlogin":"2026-12-02"}]`,
    ),
  );
const nobody = turn(
  "client-list",
  {},
  success(
    ',"clients":[{"id":"1","username":"vps123","email":"vps123@example.net","firstname":"Phillip","lastname":"Sith","company":"slbs.com","level":"Client","status":"Active","created":"2010-08-18","lastlogin":"2013-04-08"}]',
  ),
);

const newClient = turn(
  "client-create",
  {
    username: "joshop",
    password: "s3cret&=x0",
    email: "jo@example.org",
    firstname: "Jo",
    lastname: "Doe",
    company: "",
  },
  {
    body: '{"status":"success","statusmsg":"Successfully added client","username":"joshop","password":"s3cret&=x0","email":"jo@example.org","firstname":"Jo","lastname":"Doe"}',
  },
);

/** Where the machine is made, and what is chosen for it besides. */
const creation = (form: Turn["form"] = { nodegroup: "1" }) =>
  turn(
    "vserver-create",
    {
      type: "kvm",
      hostname: "example.com",
      password: "s3cret&=x0",
      username: "joshop",
      plan: "kvm-small",
      template: "centos-6.0-x86_64",
      ips: "1",
      ...form,
    },
    {
      body: '{"status":"success","statusmsg":"Virtual server created","mainipaddress":"123.123.123.123","extraipaddress":"","rootpassword":"s3cret&=x0","vserverid":"412","consoleuser":"console-P1RpHy","consolepassword":"UuasQS53","hostname":"example.com","virtid":"133","nodeid":"1"}',
    },
  );

const info = (clientid = 65) =>
  turn(
    "vserver-info",
    { vserverid: "412" },
    success(
      `,"vserverid":"412","ctid-xid":"kvm133","clientid":"${clientid}","ipaddress":"123.123.123.123","hostname":"example.com","template":"centos-6.0-x86_64","hdd":"10737418240","memory":"1073741824","swap-burst":"0","type":"kvm","cpus":"1","mac":"00:16:3e:eb:41:5e"`,
    ),
  );

const nodes = turn("node-idlist", { type: "kvm" }, success(',"nodes":"1,2"'));
const hosted = (nodeid: string, machines: ReadonlyArray<readonly [vserverid: number, clientid: number]>) =>
  turn(
    "node-virtualservers",
    { nodeid },
    success(
      `,"virtualservers":[${Array.join(
        Array.map(
          machines,
          ([vserverid, clientid]) =>
            `{"vserverid":"${vserverid}","ctid-xid":"kvm${vserverid}","clientid":"${clientid}","ipaddress":"95.45.23.7","hostname":"test574.soluslabs.net","template":"centos-5-x86_64","hdd":"10737418240","memory":"2147483648","swap-burst":"1073741824","type":"kvm","mac":"00:16:3e:73:15:b8"}`,
        ),
        ",",
      )}]`,
    ),
  );

const exists = turn("vserver-checkexists", { vserverid: "412" }, said("Virtual server exists"));
const missing = turn("vserver-checkexists", { vserverid: "412" }, failed("Virtual server not found"));
const status = (state: string) => turn("vserver-status", { vserverid: "412" }, said(state));

describe("SolusVM 1", () => {
  it.effect("lets wsctl in with an API pair in a form, at the usual port of the master", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([groups]);
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://panel.example.net:5656/api/admin/command.php");
      assert.isTrue(request?.isVerified);
      const form = new URLSearchParams(request?.body);
      assert.deepStrictEqual(
        [form.get("id"), form.get("key"), form.get("action"), form.get("rdtype")],
        ["Zq8Y2Kx1mPw4", "k3y&9Lm2", "listnodegroups", "json"],
      );
    }),
  );

  it.effect("passes on what SolusVM refuses, and is unreachable when it answers with another status", () =>
    Effect.gen(function* () {
      const { driver } = yield* converse([
        turn("listnodegroups", {}, failed("Invalid ipaddress")),
        turn("listnodegroups", {}, { status: 502, body: "" }),
      ]);
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason: "Refused", detail: "Invalid ipaddress" });
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), {
        reason: "Unreachable",
        detail: "SolusVM answered with status 502.",
      });
    }),
  );

  it.effect("makes a client for the service, and a machine for it with the password of the service", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([nobody, newClient, creation(), info()]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), {
        username: "joshop",
        data: { vserverid: "412", clientid: "65" },
      });
      yield* assertHeard;
    }),
  );

  it.effect("makes the machine on the node of the product, with what the customer chose", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [nobody, newClient, creation({ node: "node1", plan: "kvm-large", template: "debian-12-x86_64" }), info()],
        { ...settings, node: "node1", nodeGroup: null },
      );
      yield* hypervisor.create({ ...fresh, options: { planName: "kvm-large", osTemplate: "debian-12-x86_64" } });
      yield* assertHeard;
    }),
  );

  it.effect("takes the machine that an earlier attempt made for the client of the service", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        clients(),
        nodes,
        hosted("1", [[171, 1]]),
        hosted("2", [
          [168, 1],
          [412, 65],
        ]),
        info(),
      ]);
      assert.deepStrictEqual((yield* hypervisor.create(fresh)).data, { vserverid: "412", clientid: "65" });
      yield* assertHeard;
    }),
  );

  it.effect("knows the machine that an earlier attempt has left, and makes no client for that", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        clients(),
        nodes,
        hosted("1", [[171, 1]]),
        hosted("2", [[412, 65]]),
        clients("someone@example.net"),
      ]);
      const left = Option.some({ username: "joshop", data: { vserverid: "412", clientid: "65" } });
      assert.deepStrictEqual(yield* hypervisor.earlier(fresh), left);
      assert.deepStrictEqual(yield* hypervisor.earlier(fresh), Option.none());
      yield* assertHeard;
    }),
  );

  it.effect("makes the machine for a client that an earlier attempt made without one", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        clients("JO@example.org"),
        nodes,
        hosted("1", [[171, 1]]),
        hosted("2", []),
        creation(),
        info(),
      ]);
      assert.deepStrictEqual((yield* hypervisor.create(fresh)).data, { vserverid: "412", clientid: "65" });
      yield* assertHeard;
    }),
  );

  it.effect("does not take a client of the same name that belongs to someone else", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([clients("someone@example.net")]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "The client joshop of SolusVM belongs to someone else.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("does nothing to a machine that belongs to another client now", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([info(7)]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.suspend(account, "")), {
        reason: "Refused",
        detail: "The machine 412 belongs to another client of SolusVM.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("suspends and reactivates a machine", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        turn("vserver-suspend", { vserverid: "412" }, said("Virtual server suspended")),
        info(),
        turn("vserver-unsuspend", { vserverid: "412" }, said("Virtual server unsuspended")),
      ]);
      yield* hypervisor.suspend(account, "unpaid");
      yield* hypervisor.unsuspend(account);
      yield* assertHeard;
    }),
  );

  it.effect("deletes a machine with its client, once, and one that is gone already is deleted", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        exists,
        info(),
        turn("vserver-terminate", { vserverid: "412", deleteclient: "true" }, said("Virtual server terminated")),
        missing,
        groups,
        exists,
        info(),
        turn("vserver-terminate", { vserverid: "412", deleteclient: "true" }, failed("Virtual server not found")),
        missing,
        groups,
      ]);
      yield* hypervisor.terminate(account);
      yield* hypervisor.terminate(account);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("does not take a machine for gone while SolusVM does not let wsctl in", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        turn("vserver-checkexists", { vserverid: "412" }, failed("Invalid id or key")),
        turn("listnodegroups", {}, failed("Invalid id or key")),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.terminate(account)), {
        reason: "Refused",
        detail: "Invalid id or key",
      });
      yield* assertHeard;
    }),
  );

  it.effect("changes the plan by its name, and the disk with it", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        turn(
          "vserver-change",
          { vserverid: "412", plan: "kvm-small", changehdd: "true" },
          said("Virtual server updated"),
        ),
        info(),
        turn(
          "vserver-change",
          { vserverid: "412", plan: "kvm-large", changehdd: "true" },
          said("Virtual server updated"),
        ),
      ]);
      yield* hypervisor.change(account);
      yield* hypervisor.change({ ...account, options: { planName: "kvm-large" } });
      yield* assertHeard;
    }),
  );

  it.effect("gives the machine and its client the password of the service", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        turn(
          "vserver-rootpassword",
          { vserverid: "412", rootpassword: "s3cret&=x0" },
          {
            body: '{"status":"success","statusmsg":"Virtual server root password changes","rootpassword":"s3cret&=x0"}',
          },
        ),
        turn(
          "client-updatepassword",
          { username: "joshop", password: "s3cret&=x0" },
          { body: '{"status":"success","statusmsg":"Client deleted","username":"joshop","password":"s3cret&=x0"}' },
        ),
      ]);
      const give = hypervisor.setPassword ?? (() => Effect.die("SolusVM takes passwords."));
      yield* give(account);
      yield* assertHeard;
    }),
  );

  it.effect("has no link to sign in, nor tells what a machine uses", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([]);
      assert.isUndefined(hypervisor.login);
      assert.isUndefined(hypervisor.usage);
      assert.isUndefined(hypervisor.newPassword);
      yield* assertHeard;
    }),
  );
});

/** Does what the driver offers for machines, which it must offer. */
const acting = (hypervisor: Panel, action: MachineAction) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(hypervisor.act?.[action])), (run) => run(account));

describe("What can be done to a machine of SolusVM 1", () => {
  it.effect("starts a machine that does not run, and leaves one that runs", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        status("offline"),
        turn("vserver-boot", { vserverid: "412" }, said("Virtual server booted")),
        info(),
        status("online"),
      ]);
      yield* acting(hypervisor, "start");
      yield* acting(hypervisor, "start");
      yield* assertHeard;
    }),
  );

  it.effect("shuts down a machine that runs, and leaves one that does not", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        status("online"),
        turn("vserver-shutdown", { vserverid: "412" }, said("Virtual server shutdown")),
        info(),
        status("offline"),
      ]);
      yield* acting(hypervisor, "shutdown");
      yield* acting(hypervisor, "shutdown");
      yield* assertHeard;
    }),
  );

  it.effect("restarts a machine that runs, and starts one that does not", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        status("online"),
        turn("vserver-reboot", { vserverid: "412" }, said("Virtual server rebooted")),
        info(),
        status("offline"),
        turn("vserver-boot", { vserverid: "412" }, said("Virtual server booted")),
      ]);
      yield* acting(hypervisor, "reboot");
      yield* acting(hypervisor, "reboot");
      yield* assertHeard;
    }),
  );

  it.effect("reinstalls the template of the product", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        info(),
        turn(
          "vserver-rebuild",
          { vserverid: "412", template: "centos-6.0-x86_64" },
          said("Virtual server is being rebuilt"),
        ),
      ]);
      yield* acting(hypervisor, "reinstall");
      yield* assertHeard;
    }),
  );
});
