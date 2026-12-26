import { assert, layer } from "@effect/vitest";
import { Domain, type Panel } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Received, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Fiber, Option, Record, Redacted, Schema, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import { proxmox } from "../src/Proxmox.ts";

const { account: shop, givePassword, play, server: other } = Panels;

const server: Panel.Server = { ...other, username: "root@pam!billing", secret: Redacted.make("0b6c-secret") };

const tag = `wsctl-${shop.id}`;
const fresh: Panel.Account = { ...shop, username: "jo" };
const account: Panel.Account = { ...fresh, data: { vmid: "101" } };

const sshKey = Domain.SshKey.make(
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOGSoZ9yfH3ocwFo+pdEe1YkNDDSP9xn9oGQeLhmWQhH jo@example.com",
);

const container = {
  node: "pve1",
  guest: "lxc",
  template: "local:vztmpl/debian-12.tar.zst",
  clone: null,
  cores: 2,
  memoryMegabytes: 2048,
  diskGigabytes: 20,
  storage: "local-zfs",
  bridge: "vmbr1",
  cloudInit: false,
  start: true,
} as const;

const machine = { ...container, guest: "qemu", template: "", clone: 9000, cores: 4, storage: "ceph", cloudInit: true };

interface Turn {
  /** The method and the path of a request. */
  readonly request: string;
  readonly parameters: Readonly<Record<string, string>>;
  readonly reply: Reply;
}

const turn = (request: string, reply: Reply, parameters: Turn["parameters"] = {}): Turn => ({
  request,
  parameters,
  reply,
});

const yes = (data = "null"): Reply => ({ body: `{"success":1,"data":${data}}` });
const no = (message: string, errors = "{}"): Reply => ({
  body: `{"success":0,"status":500,"message":"${message}\\n","errors":${errors},"data":null}`,
});

const heardIn = ({ body, method, url }: Received): Omit<Turn, "reply"> => ({
  request: `${method} ${decodeURIComponent(String.replace("/api2/extjs", "")(url.pathname))}`,
  parameters: Record.fromEntries(
    method === "GET" || method === "DELETE" ? url.searchParams : new URLSearchParams(body),
  ),
});

/** Proxmox as it speaks in a conversation, which is an answer to each request in turn. */
const converse = Effect.fnUntraced(function* (conversation: ReadonlyArray<Turn>, settings: Schema.Json = container) {
  const replies = conversation[Symbol.iterator]();
  const { driver, received } = yield* play(proxmox, () => replies.next().value?.reply ?? { status: 404, body: "" });
  return {
    driver,
    hypervisor: yield* driver.open(server, settings),
    received,
    /** That everything was asked, and nothing else. */
    assertHeard: Effect.map(received, (requests) =>
      assert.deepStrictEqual(Array.map(requests, heardIn), Array.map(conversation, Struct.omit(["reply"]))),
    ),
  };
});

const task = (kind: string, id = 101) => `UPID:pve1:000A1B2C:0123ABCD:65000000:${kind}:${id}:root@pam!billing:`;
const ending = (kind: string, reply = yes('{"status":"stopped","exitstatus":"OK"}'), id = 101) =>
  turn(`GET /nodes/pve1/tasks/${task(kind, id)}/status`, reply);

const listing = (guest: string) => turn("GET /cluster/resources", yes(`[${guest}]`), { type: "vm" });
const guestIn = (node: string, type: string, tags = tag) =>
  `{"id":"${type}/101","vmid":101,"node":"${node}","type":"${type}","status":"running","tags":"${tags}"}`;

const stateOf = (guest: string, status: string) =>
  turn(`GET ${guest}/status/current`, yes(`{"status":"${status}","vmid":101}`));

/** The beginning of every creation. */
const lookup = (type: "lxc" | "qemu", neighbours = "[]") => [
  turn("GET /nodes/pve1/tasks", yes("[]"), { source: "active", typefilter: type === "lxc" ? "vzcreate" : "qmclone" }),
  turn(`GET /nodes/pve1/${type}`, yes(neighbours)),
];

const nextId = (reply: Reply = yes('"101"')) => turn("GET /cluster/nextid", reply);
const isFree = (reply: Reply = yes('"101"')) => turn("GET /cluster/nextid", reply, { vmid: "101" });

const createContainer = (reply: Reply, parameters: Turn["parameters"] = {}) =>
  turn("POST /nodes/pve1/lxc", reply, {
    vmid: "101",
    ostemplate: "local:vztmpl/debian-12.tar.zst",
    hostname: "example.com",
    tags: tag,
    password: "s3cret&=x",
    cores: "2",
    memory: "2048",
    rootfs: "local-zfs:20",
    net0: "name=eth0,bridge=vmbr1,ip=dhcp",
    unprivileged: "1",
    ...parameters,
  });

const clone = (reply: Reply) =>
  turn("POST /nodes/pve1/qemu/9000/clone", reply, { newid: "101", name: tag, full: "1", storage: "ceph" });

const configureMachine = (reply: Reply, parameters: Turn["parameters"] = {}) =>
  turn("PUT /nodes/pve1/qemu/101/config", reply, {
    name: "example.com",
    tags: tag,
    cores: "4",
    memory: "2048",
    ciuser: "jo",
    cipassword: "s3cret&=x",
    ipconfig0: "ip=dhcp",
    ...parameters,
  });

const startOf = (guest: string, kind: string) => [
  stateOf(guest, "stopped"),
  turn(`POST ${guest}/status/start`, yes(`"${task(kind)}"`)),
  ending(kind),
];

/** Waits, in real time, until there were as many requests. */
const until = (received: Effect.Effect<ReadonlyArray<Received>>, count: number) =>
  TestClock.withLive(
    Effect.repeat(Effect.andThen(Effect.sleep("1 millis"), received), { until: ({ length }) => length >= count }),
  );

layer(database())("Proxmox", (it) => {
  it.effect("lets wsctl in with a token, at the usual port of a server with a valid certificate", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([turn("GET /version", yes('{"version":"8.3.0","release":"8.3"}'))]);
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(request?.url.href, "https://panel.example.net:8006/api2/extjs/version");
      assert.strictEqual(request?.headers["authorization"], "PVEAPIToken=root@pam!billing=0b6c-secret");
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect("is found at another port, with any certificate", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([turn("GET /version", yes('{"version":"8.3.0"}'))]);
      yield* driver.test({ ...server, port: 443, verified: false });
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "panel.example.net");
      assert.isFalse(request?.isVerified);
    }),
  );

  it.effect.each([
    [{ status: 401, body: "" }, "Refused", "Proxmox does not accept the token."],
    [{ status: 595, body: "no route to host" }, "Unreachable", "Proxmox answered with status 595."],
    [yes('{"version":""}'), "Unreachable", "The answer makes no sense (status 200)."],
    [{ body: "<html></html>" }, "Unreachable", "The answer makes no sense (status 200)."],
    [no("Permission check failed (/, Sys.Audit)"), "Refused", "Permission check failed (/, Sys.Audit)"],
  ] as const)("says with %j that it is not ready", ([reply, reason, detail]) =>
    Effect.gen(function* () {
      const { driver } = yield* converse([turn("GET /version", reply)]);
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason, detail });
    }),
  );
});

layer(database())("A container", (it) => {
  it("needs a disk and a bridge, which a virtual machine has from its template", () => {
    const isRight = Schema.is(proxmox.settings);
    const product = {
      node: "pve1",
      template: "",
      clone: null,
      cores: 2,
      memoryMegabytes: 2048,
      diskGigabytes: null,
      storage: "local",
      bridge: "",
      cloudInit: false,
      start: true,
    };
    assert.isTrue(isRight({ ...product, guest: "qemu" }));
    assert.isFalse(isRight({ ...product, guest: "lxc" }));
    assert.isTrue(isRight({ ...product, guest: "lxc", diskGigabytes: 8, bridge: "vmbr0" }));
  });

  it.effect("is created and started", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        ...lookup("lxc"),
        nextId(),
        createContainer(yes(`"${task("vzcreate")}"`)),
        ending("vzcreate"),
        ...startOf("/nodes/pve1/lxc/101", "vzstart"),
      ]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "root", data: { vmid: "101" } });
      yield* assertHeard;
    }),
  );

  it.effect("has what the customer chose", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("lxc"),
          nextId(yes("101")),
          createContainer(yes(`"${task("vzcreate")}"`), {
            ostemplate: "local:vztmpl/alpine.tar.xz",
            hostname: "vm101",
            memory: "4096",
            rootfs: "local-zfs:40",
          }),
          ending("vzcreate", yes('{"status":"stopped","exitstatus":"WARNINGS: 1"}')),
        ],
        { ...container, start: false },
      );
      yield* hypervisor.create({
        ...fresh,
        domain: null,
        options: {
          memoryMegabytes: "4096",
          diskGigabytes: "40",
          template: "local:vztmpl/alpine.tar.xz",
          cores: "",
          backups: "weekly",
        },
      });
      yield* assertHeard;
    }),
  );

  it.effect("gets the key of whoever ordered it beside the password", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("lxc"),
          nextId(),
          createContainer(yes(`"${task("vzcreate")}"`), { "ssh-public-keys": sshKey }),
          ending("vzcreate"),
        ],
        { ...container, start: false },
      );
      yield* hypervisor.create({ ...fresh, sshKey });
      yield* assertHeard;
    }),
  );

  it.effect("is found if it was created already and the answer got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        turn("GET /nodes/pve1/tasks", yes(`[{"upid":"${task("vzcreate")}","status":"RUNNING"}]`), {
          source: "active",
          typefilter: "vzcreate",
        }),
        ending("vzcreate"),
        turn("GET /nodes/pve1/lxc", yes(`[{"vmid":"100","name":"a"},{"vmid":"101","name":"b","tags":"shop;${tag}"}]`)),
        stateOf("/nodes/pve1/lxc/101", "running"),
      ]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "root", data: { vmid: "101" } });
      yield* assertHeard;
    }),
  );

  it.effect("is not created if Proxmox refuses, which says why", () =>
    Effect.gen(function* () {
      const reply = no(
        "Parameter verification failed.",
        `{"cores":"too many\\n","rootfs":"storage 'local-zfs' does not exist\\n"}`,
      );
      const { assertHeard, hypervisor } = yield* converse([
        ...lookup("lxc"),
        nextId(),
        createContainer(reply),
        isFree(),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "Parameter verification failed. cores: too many; rootfs: storage 'local-zfs' does not exist",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is created later if another guest got the same ID at the same time", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        ...lookup("lxc"),
        nextId(),
        createContainer(no("unable to create CT 101 - CT 101 already exists")),
        isFree(no("Parameter verification failed.", '{"vmid":"guest ID 101 is already in use"}')),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Unreachable",
        detail: "unable to create CT 101 - CT 101 already exists",
      });
      yield* assertHeard;
    }),
  );

  it.effect("does not stay if it cannot be started", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        ...lookup("lxc"),
        nextId(),
        createContainer(yes(`"${task("vzcreate")}"`)),
        ending("vzcreate"),
        stateOf("/nodes/pve1/lxc/101", "stopped"),
        turn("POST /nodes/pve1/lxc/101/status/start", yes(`"${task("vzstart")}"`)),
        ending("vzstart", yes('{"status":"stopped","exitstatus":"startup for container \'101\' failed"}')),
        stateOf("/nodes/pve1/lxc/101", "stopped"),
        turn("DELETE /nodes/pve1/lxc/101", yes(`"${task("vzdestroy")}"`), { purge: "1" }),
        ending("vzdestroy"),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "startup for container '101' failed",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is suspended by turning it off, on the node where it is now", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        stateOf("/nodes/pve1/lxc/101", "running"),
        turn("POST /nodes/pve1/lxc/101/status/stop", yes(`"${task("vzstop")}"`)),
        ending("vzstop"),
        listing(guestIn("pve2", "lxc")),
        stateOf("/nodes/pve2/lxc/101", "stopped"),
      ]);
      yield* hypervisor.suspend(account, "overdue");
      yield* hypervisor.suspend(account, "overdue");
      yield* assertHeard;
    }),
  );

  it.effect("is suspended later if a backup is being made", () =>
    Effect.gen(function* () {
      const { hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        stateOf("/nodes/pve1/lxc/101", "running"),
        turn("POST /nodes/pve1/lxc/101/status/stop", no("CT is locked (backup)")),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.suspend(account, "overdue")), {
        reason: "Unreachable",
        detail: "CT is locked (backup)",
      });
    }),
  );

  it.effect("is turned off and deleted with everything that refers to it", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        stateOf("/nodes/pve1/lxc/101", "running"),
        turn("POST /nodes/pve1/lxc/101/status/stop", yes(`"${task("vzstop")}"`)),
        ending("vzstop"),
        turn("DELETE /nodes/pve1/lxc/101", yes(`"${task("vzdestroy")}"`), { purge: "1" }),
        ending("vzdestroy"),
      ]);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("is deleted if it does not exist any more", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        turn("GET /cluster/resources", yes("[]"), { type: "vm" }),
        isFree(),
      ]);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("is not called deleted if the token may not see it", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        turn("GET /cluster/resources", yes("[]"), { type: "vm" }),
        isFree(no("Parameter verification failed.", '{"vmid":"guest ID 101 is already in use"}')),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.terminate(account)), {
        reason: "Refused",
        detail: "Proxmox does not list the guest 101, but does not call its ID free either.",
      });
      yield* assertHeard;
    }),
  );

  it.effect.each(["", "wsctl-019b3a5e-0000-7000-8000-000000000002"])(
    "is left alone if it has the ID of the service, but the tag %j",
    (tags) =>
      Effect.gen(function* () {
        const { assertHeard, hypervisor } = yield* converse([listing(guestIn("pve1", "lxc", tags))]);
        assert.deepStrictEqual(yield* failureOf(hypervisor.terminate(account)), {
          reason: "Refused",
          detail: `The guest 101 does not have the tag ${tag}. It may belong to someone else.`,
        });
        yield* assertHeard;
      }),
  );

  it.effect("must exist to be changed", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        turn("GET /cluster/resources", yes("[]"), { type: "vm" }),
        isFree(),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.unsuspend(fresh)), {
        reason: "Refused",
        detail: "It is not known which guest the service has.",
      });
      assert.deepStrictEqual(yield* failureOf(hypervisor.unsuspend(account)), {
        reason: "Refused",
        detail: "The guest does not exist any more.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("gets more of everything", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        turn("PUT /nodes/pve1/lxc/101/config", yes(), { cores: "8", memory: "2048" }),
        turn("GET /nodes/pve1/lxc/101/config", yes('{"rootfs":"local-zfs:subvol-101-disk-0,size=20G"}')),
        turn("PUT /nodes/pve1/lxc/101/resize", yes(`"${task("resize")}"`), { disk: "rootfs", size: "1T" }),
        ending("resize"),
      ]);
      yield* hypervisor.change({ ...account, options: { cores: "8", diskGigabytes: "1024" } });
      yield* assertHeard;
    }),
  );

  it.effect("keeps a disk that has the right size", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        turn("PUT /nodes/pve1/lxc/101/config", yes(), { cores: "2", memory: "2048" }),
        turn("GET /nodes/pve1/lxc/101/config", yes('{"rootfs":"local-zfs:subvol-101-disk-0,size=20G"}')),
      ]);
      yield* hypervisor.change(account);
      yield* assertHeard;
    }),
  );

  it.effect.each([{ memoryMegabytes: "-1" }, { cores: "two" }, { guest: "docker" }])(
    "is not changed if the customer could choose %j",
    (options) =>
      Effect.gen(function* () {
        const { assertHeard, hypervisor } = yield* converse([]);
        const { detail, reason } = yield* failureOf(hypervisor.change({ ...account, options }));
        assert.strictEqual(reason, "Refused");
        assert.match(detail, /^The options of the service do not fit: /);
        yield* assertHeard;
      }),
  );

  it.effect("does not get a password from outside", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([]);
      assert.strictEqual((yield* failureOf(givePassword(hypervisor, account))).reason, "Unsupported");
      yield* assertHeard;
    }),
  );

  it.effect("tells how full its disk is", () =>
    Effect.gen(function* () {
      const { hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        turn(
          "GET /nodes/pve1/lxc/101/status/current",
          yes('{"status":"running","disk":1073741824,"maxdisk":21474836480,"netin":12345}'),
        ),
      ]);
      assert.deepStrictEqual(yield* hypervisor.usage?.(account) ?? Effect.void, {
        diskMegabytes: 1024,
        diskLimit: 20_480,
        trafficMegabytes: null,
        trafficLimit: null,
      });
    }),
  );

  it.effect("tells what it does, with its addresses on the network cards that Proxmox gave it", () =>
    Effect.gen(function* () {
      const guest = "/nodes/pve1/lxc/101";
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        turn(
          `GET ${guest}/status/current`,
          yes(
            '{"status":"running","cpu":0.034,"cpus":2,"mem":429916160,"maxmem":2147483648,"disk":1073741824,"maxdisk":21474836480}',
          ),
        ),
        turn(
          `GET ${guest}/config`,
          yes('{"cores":2,"net0":"name=eth0,bridge=vmbr1,hwaddr=BC:24:11:0A:0B:0C,ip=dhcp,type=veth"}'),
        ),
        turn(
          `GET ${guest}/interfaces`,
          yes(
            Array.join(
              [
                '[{"name":"lo","hwaddr":"00:00:00:00:00:00","inet":"127.0.0.1/8","inet6":"::1/128"}',
                '{"name":"eth0","hwaddr":"bc:24:11:0a:0b:0c","inet":"203.0.113.24/24","inet6":"fe80::be24:11ff:fe0a:b0c/64","ip-addresses":[{"ip-address":"2001:db8::24","ip-address-type":"inet6","prefix":64},{"ip-address":"203.0.113.24","ip-address-type":"inet","prefix":24}]}',
                '{"name":"docker0","hwaddr":"02:42:ac:11:00:01","inet":"172.17.0.1/16"}]',
              ],
              ",",
            ),
          ),
        ),
        listing(guestIn("pve1", "lxc")),
        turn(`GET ${guest}/status/current`, yes('{"status":"stopped","cpu":0,"cpus":2,"mem":0,"maxmem":2147483648}')),
      ]);
      const doing = hypervisor.machine ?? (() => Effect.die("Proxmox tells what a guest does."));
      assert.deepStrictEqual(yield* doing(account), {
        isRunning: true,
        cores: 2,
        load: 0.034,
        memoryMegabytes: 410,
        memoryLimit: 2048,
        diskMegabytes: 1024,
        diskLimit: 20_480,
        addresses: [
          { address: "203.0.113.24", reverse: null },
          { address: "2001:db8::24", reverse: null },
        ],
      });
      assert.deepStrictEqual(yield* doing(account), {
        isRunning: false,
        cores: 2,
        load: null,
        memoryMegabytes: null,
        memoryLimit: 2048,
        diskMegabytes: null,
        diskLimit: null,
        addresses: [],
      });
      yield* assertHeard;
    }),
  );
});

layer(database())("A virtual machine", (it) => {
  const guest = "/nodes/pve1/qemu/101";

  it.effect("is cloned, configured and started", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu"),
          nextId(),
          clone(yes(`"${task("qmclone", 9000)}"`)),
          ending("qmclone", undefined, 9000),
          configureMachine(yes()),
          ...startOf(guest, "qmstart"),
        ],
        machine,
      );
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "jo", data: { vmid: "101" } });
      yield* assertHeard;
    }),
  );

  it.effect("is told no user and no password without cloud-init", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu"),
          nextId(),
          clone(yes(`"${task("qmclone", 9000)}"`)),
          ending("qmclone", undefined, 9000),
          turn(`PUT ${guest}/config`, yes(), { name: "example.com", tags: tag, cores: "4", memory: "2048" }),
        ],
        { ...machine, cloudInit: false, start: false },
      );
      yield* hypervisor.create(fresh);
      yield* assertHeard;
      assert.strictEqual((yield* failureOf(givePassword(hypervisor, account))).reason, "Unsupported");
    }),
  );

  it.effect("is completed if an earlier attempt has cloned it", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu", `[{"vmid":9000,"name":"debian","template":1},{"vmid":101,"name":"${tag}"}]`),
          configureMachine(yes()),
          ...startOf(guest, "qmstart"),
        ],
        machine,
      );
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "jo", data: { vmid: "101" } });
      yield* assertHeard;
    }),
  );

  it.effect("is known to be of the service as soon as it is cloned, when it has no tag yet", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(lookup("qemu", `[{"vmid":101,"name":"${tag}"}]`), machine);
      const left = Option.some({ username: "jo", data: { vmid: "101" } });
      assert.deepStrictEqual(yield* hypervisor.earlier(fresh), left);
      yield* assertHeard;
      const nothing = yield* converse(lookup("qemu", `[{"vmid":101,"name":"shop"}]`), machine);
      assert.deepStrictEqual(yield* nothing.hypervisor.earlier(fresh), Option.none());
    }),
  );

  it.effect("stays if an earlier attempt has cloned it and its configuration is refused", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [...lookup("qemu", `[{"vmid":101,"name":"shop","tags":"${tag}"}]`), configureMachine(no("too many cores"))],
        machine,
      );
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "too many cores",
      });
      yield* assertHeard;
    }),
  );

  it.effect("does not exist if its template could not be cloned", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu"),
          nextId(),
          clone(yes(`"${task("qmclone", 9000)}"`)),
          ending("qmclone", yes(`{"status":"stopped","exitstatus":"storage 'ceph' is full"}`), 9000),
          isFree(),
        ],
        machine,
      );
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "storage 'ceph' is full",
      });
      yield* assertHeard;
    }),
  );

  it.effect("does not stay if its configuration is refused", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu"),
          nextId(),
          clone(yes(`"${task("qmclone", 9000)}"`)),
          ending("qmclone", undefined, 9000),
          configureMachine(no("too many cores")),
          stateOf(guest, "stopped"),
          turn(`DELETE ${guest}`, yes(`"${task("qmdestroy")}"`), { purge: "1" }),
          ending("qmdestroy"),
        ],
        machine,
      );
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "too many cores",
      });
      yield* assertHeard;
    }),
  );

  it.effect("stays for the next attempt if there is no answer", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu"),
          nextId(),
          clone(yes(`"${task("qmclone", 9000)}"`)),
          ending("qmclone", undefined, 9000),
          configureMachine({ status: 596, body: "" }),
        ],
        machine,
      );
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Unreachable",
        detail: "Proxmox answered with status 596.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("needs a template", () =>
    Effect.gen(function* () {
      const missing = { reason: "Refused", detail: "The product does not say what its guests are made from." };
      const { assertHeard, hypervisor } = yield* converse([], { ...machine, clone: null });
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), missing);
      const containers = yield* converse([], { ...container, template: "" });
      assert.deepStrictEqual(yield* failureOf(containers.hypervisor.create(fresh)), missing);
      yield* assertHeard;
    }),
  );

  it.effect("is unsuspended by turning it on", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          listing(guestIn("pve1", "qemu")),
          ...startOf(guest, "qmstart"),
          listing(guestIn("pve1", "qemu")),
          stateOf(guest, "running"),
        ],
        machine,
      );
      yield* hypervisor.unsuspend(account);
      yield* hypervisor.unsuspend(account);
      yield* assertHeard;
    }),
  );

  it.effect("keeps the disk of its template", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [listing(guestIn("pve1", "qemu")), turn(`PUT ${guest}/config`, yes(), { cores: "4", memory: "2048" })],
        machine,
      );
      yield* hypervisor.change(account);
      yield* assertHeard;
    }),
  );

  it.effect("gets a key through cloud-init, encoded as Proxmox wants it, and none without that", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          ...lookup("qemu", `[{"vmid":"101","name":"b","tags":"${tag}"}]`),
          configureMachine(yes(), { sshkeys: encodeURIComponent(sshKey) }),
        ],
        { ...machine, start: false },
      );
      yield* hypervisor.create({ ...fresh, sshKey });
      yield* assertHeard;
      const { hypervisor: bare } = yield* converse([], { ...machine, cloudInit: false });
      assert.strictEqual((yield* failureOf(bare.create({ ...fresh, sshKey }))).reason, "Unsupported");
    }),
  );

  it.effect("tells what it does, and its addresses only through the agent in its system", () =>
    Effect.gen(function* () {
      const doing = [
        listing(guestIn("pve1", "qemu")),
        turn(
          `GET ${guest}/status/current`,
          yes(
            '{"status":"running","cpu":0.5,"cpus":4,"mem":1073741824,"maxmem":4294967296,"disk":0,"maxdisk":85899345920}',
          ),
        ),
        turn(`GET ${guest}/config`, yes('{"net0":"virtio=BC:24:11:0A:0B:0C,bridge=vmbr1"}')),
      ];
      const cards = `GET ${guest}/agent/network-get-interfaces`;
      const told =
        '{"result":[{"name":"ens18","hardware-address":"bc:24:11:0a:0b:0c","ip-addresses":[{"ip-address":"198.51.100.7","ip-address-type":"ipv4","prefix":24},{"ip-address":"fe80::1","ip-address-type":"ipv6","prefix":64},{"ip-address":"$(reboot)"}]}]}';
      const { assertHeard, hypervisor } = yield* converse(
        [...doing, turn(cards, yes(told)), ...doing, turn(cards, no("QEMU guest agent is not running"))],
        machine,
      );
      const asked = hypervisor.machine ?? (() => Effect.die("Proxmox tells what a guest does."));
      const running = {
        isRunning: true,
        cores: 4,
        load: 0.5,
        memoryMegabytes: 1024,
        memoryLimit: 4096,
        diskMegabytes: null,
        diskLimit: 81_920,
        addresses: [{ address: "198.51.100.7", reverse: null }],
      };
      assert.deepStrictEqual(yield* asked(account), running);
      assert.deepStrictEqual(yield* asked(account), { ...running, addresses: [] });
      yield* assertHeard;
    }),
  );

  it.effect("gets a password through cloud-init, and does not tell how full its disk is", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [listing(guestIn("pve1", "qemu")), turn(`PUT ${guest}/config`, yes(), { cipassword: "s3cret&=x" })],
        machine,
      );
      yield* givePassword(hypervisor, account);
      yield* assertHeard;
      assert.isUndefined(hypervisor.usage);
    }),
  );
});

layer(database())("A task of Proxmox", (it) => {
  const running = ending("vzstop", yes('{"status":"running"}'));
  const beginning = [
    listing(guestIn("pve1", "lxc")),
    stateOf("/nodes/pve1/lxc/101", "running"),
    turn("POST /nodes/pve1/lxc/101/status/stop", yes(`"${task("vzstop")}"`)),
  ];

  it.effect("is looked at every two seconds until it has ended", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor, received } = yield* converse([...beginning, running, running, ending("vzstop")]);
      const fiber = yield* Effect.forkChild(hypervisor.suspend(account, "overdue"));
      yield* until(received, 4);
      yield* TestClock.adjust("1999 millis");
      assert.strictEqual((yield* received).length, 4);
      yield* TestClock.adjust("1 millis");
      yield* until(received, 5);
      yield* TestClock.adjust("2 seconds");
      yield* Fiber.join(fiber);
      yield* assertHeard;
    }),
  );

  it.effect("is not waited for longer than 15 minutes", () =>
    Effect.gen(function* () {
      const { hypervisor, received } = yield* converse([...beginning, ...Array.replicate(running, 1000)]);
      const fiber = yield* Effect.forkChild(failureOf(hypervisor.suspend(account, "overdue")));
      yield* until(received, 4);
      yield* TestClock.adjust("15 minutes");
      assert.deepStrictEqual(yield* Fiber.join(fiber), {
        reason: "Unreachable",
        detail: `The task ${task("vzstop")} did not end within 15 minutes.`,
      });
    }),
  );

  it.effect("can be left while it is waited for", () =>
    Effect.gen(function* () {
      const { hypervisor, received } = yield* converse([...beginning, running]);
      const fiber = yield* Effect.forkChild(hypervisor.suspend(account, "overdue"));
      yield* until(received, 4);
      yield* Fiber.interrupt(fiber);
      yield* TestClock.adjust("1 minute");
      assert.strictEqual((yield* received).length, 4);
    }),
  );
});

/** Does what the driver offers for guests, which it must offer. */
const acting = (hypervisor: Panel.Panel, action: Panel.MachineAction) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(hypervisor.act?.[action])), (run) => run(account));

layer(database())("What can be done to a guest", (it) => {
  const lxc = "/nodes/pve1/lxc/101";

  it.effect("shuts it down by asking its system, and only if it runs", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        stateOf(lxc, "running"),
        turn(`POST ${lxc}/status/shutdown`, yes(`"${task("vzshutdown")}"`)),
        ending("vzshutdown"),
        listing(guestIn("pve1", "lxc")),
        stateOf(lxc, "stopped"),
      ]);
      yield* acting(hypervisor, "shutdown");
      yield* acting(hypervisor, "shutdown");
      yield* assertHeard;
    }),
  );

  it.effect("restarts it, or starts it if it is off", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        stateOf(lxc, "running"),
        turn(`POST ${lxc}/status/reboot`, yes(`"${task("vzreboot")}"`)),
        ending("vzreboot"),
        listing(guestIn("pve1", "lxc")),
        stateOf(lxc, "stopped"),
        ...startOf(lxc, "vzstart"),
      ]);
      yield* acting(hypervisor, "reboot");
      yield* acting(hypervisor, "reboot");
      yield* assertHeard;
    }),
  );

  it.effect("makes a container anew over itself, with the same ID", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing(guestIn("pve1", "lxc")),
        stateOf(lxc, "running"),
        turn(`POST ${lxc}/status/stop`, yes(`"${task("vzstop")}"`)),
        ending("vzstop"),
        createContainer(yes(`"${task("vzcreate")}"`), { force: "1" }),
        ending("vzcreate"),
        ...startOf(lxc, "vzstart"),
      ]);
      yield* acting(hypervisor, "reinstall");
      yield* assertHeard;
    }),
  );

  it.effect("clones a virtual machine anew into its ID", () =>
    Effect.gen(function* () {
      const guest = "/nodes/pve1/qemu/101";
      const { assertHeard, hypervisor } = yield* converse(
        [
          listing(guestIn("pve1", "qemu")),
          stateOf(guest, "running"),
          turn(`POST ${guest}/status/stop`, yes(`"${task("qmstop")}"`)),
          ending("qmstop"),
          turn(`DELETE ${guest}`, yes(`"${task("qmdestroy")}"`), { purge: "1" }),
          ending("qmdestroy"),
          clone(yes(`"${task("qmclone", 9000)}"`)),
          ending("qmclone", undefined, 9000),
          configureMachine(yes()),
          ...startOf(guest, "qmstart"),
        ],
        machine,
      );
      yield* acting(hypervisor, "reinstall");
      yield* assertHeard;
    }),
  );

  it.effect("does nothing to a guest that is not there", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([listing(""), isFree()]);
      assert.strictEqual((yield* failureOf(acting(hypervisor, "reboot"))).reason, "Refused");
      yield* assertHeard;
    }),
  );
});
