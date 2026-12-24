import { NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { assert, layer } from "@effect/vitest";
import {
  Array,
  Config,
  Context,
  DateTime,
  Effect,
  FileSystem,
  HashMap,
  Layer,
  Option,
  Order,
  Path,
  Ref,
  Stream,
  String,
  Struct,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { Tar } from "effect/encoding";
import { ChildProcess } from "effect/process";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { type BackupPlan, type SftpTarget, stateOf } from "#domain/Backups";
import { CalendarDate } from "#domain/CalendarDate";
import type { StoreId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import * as Backups from "#server/Backups";
import { Database } from "#server/database/Database";
import * as Failures from "#server/Failures";
import * as Health from "#server/Health";
import { inquiry, operation } from "#server/Operation";
import * as Stores from "#server/stores/Stores";
import * as Support from "#server/Support";
import * as Worker from "#server/Worker";

import * as TestDatabase from "../support/database.ts";
import { addDepartment, answerOf, upload } from "../support/desk.ts";
import * as S3 from "../support/s3.ts";
import { SftpServer, type Trouble, user } from "../support/sftp.ts";
import * as World from "../support/world.ts";

const addBucket = Stores.add({
  name: "Backups",
  endpoint: new URL("https://s3.eu-west-1.example"),
  region: "eu-west-1",
  pathStyle: false,
  accessKey: S3.keys.accessKey,
  secretKey: S3.keys.secretKey,
  bucket: "wsctl-files",
  prefix: "wsctl/",
});

const inBucket = (storeId: StoreId): BackupPlan => ({
  target: { _tag: "Bucket", storeId },
  keepDays: 2,
  restoredOn: null,
});

/** How each was made, the latest first: what became of it, and its steps with what stood against them. */
const course = Effect.map(inquiry(Backups.runs()), ({ entries }) =>
  Array.map(entries, (run) => ({
    state: stateOf(run),
    steps: Array.map(run.steps, ({ step, trouble }) => (trouble === null ? step : `${step} failed`)),
  })),
);

const names = Effect.map(inquiry(Backups.copies), Array.map(Struct.get("name")));

/** A server that takes the copies by SFTP, and the key of wsctl. */
const atServer = Effect.gen(function* () {
  const server = yield* SftpServer;
  yield* server.authorize(yield* Backups.makeKey());
  yield* Backups.save({
    target: {
      _tag: "Sftp",
      host: HostName.make("127.0.0.1"),
      port: server.port,
      user,
      directory: "backups",
      hostKey: server.hostKey,
    },
    keepDays: 7,
    restoredOn: null,
  });
  return {
    ...server,
    is: (trouble: Trouble) => Ref.set(server.trouble, trouble),
    /** The names of all that lies there. */
    held: Effect.map(Ref.get(server.files), (files) =>
      Array.sort(Array.fromIterable(HashMap.keys(files)), Order.String),
    ),
  };
});

/** The entries of a backup, by their paths, with what they hold. Nobody but their owner reads what is unpacked. */
const unpacked = <E>(content: Stream.Stream<Uint8Array, E>) =>
  content.pipe(
    Stream.pipeThroughChannel(Tar.decode()),
    Stream.tap(({ header }) => Effect.sync(() => assert.strictEqual(header.mode, 0o600))),
    Stream.mapEffect((entry) =>
      Effect.map(Stream.mkUint8Array(entry.body), (bytes) => [entry.header.path, bytes] as const),
    ),
    Stream.runCollect,
    Effect.map(HashMap.fromIterable),
  );

const tags = Effect.map(
  inquiry(Database.use(({ read }) => read.query.activities.findMany({ columns: { activity: true } }))),
  Array.map(({ activity }) => activity._tag),
);

/** Restores a dump into an empty database of its own, as the guide says, and answers the names of its customers. */
const restore = (dump: Uint8Array) =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(yield* files.makeTempDirectoryScoped(), "database.dump");
    yield* files.writeFile(file, dump);
    const server = yield* SqlClient.SqlClient;
    const name = `wsctl_restored_${yield* (yield* SecureRandom.SecureRandom).uuidV4()}`;
    yield* Effect.acquireRelease(server`CREATE DATABASE ${server(name)}`, () =>
      Effect.orDie(server`DROP DATABASE ${server(name)} WITH (FORCE)`),
    );
    const address = new URL(yield* Config.String("WSCTL_TEST_DATABASE_URL"));
    address.pathname = `/${name}`;
    const restoring = yield* ChildProcess.make("pg_restore", ["--no-owner", `--dbname=${address.href}`, file]);
    assert.strictEqual(yield* restoring.exitCode, 0);
    const restoredDatabase = yield* Layer.build(
      PgClient.layerConfig({ url: Config.Redacted("WSCTL_TEST_DATABASE_URL"), database: Config.succeed(name) }),
    );
    const sql = Context.get(restoredDatabase, SqlClient.SqlClient);
    const rows = yield* sql<{ readonly name: string }>`SELECT name FROM customers`;
    return Array.map(rows, Struct.get("name"));
  });

/** Beside the database of the test, on the same server. */
const restored = (dump: Uint8Array) =>
  Effect.scoped(
    Effect.flatMap(Layer.build(Layer.merge(NodeServices.layer, TestDatabase.copying)), (outside) =>
      Effect.provideContext(restore(dump), outside),
    ),
  );

layer(Layer.provideMerge(SftpServer.layer, World.layer), { buildPerTest: true })("Backups", (test) => {
  test.effect("are not made while they have nowhere to go", () =>
    Effect.gen(function* () {
      yield* Backups.order;
      assert.deepStrictEqual(yield* World.waiting, []);
      assert.deepStrictEqual(yield* names, []);
    }),
  );

  test.effect("hold the database and the files on the machine, and can be restored", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Ada Lovelace");
      const departmentId = yield* addDepartment("Support");
      yield* Support.openAsGuest(
        {
          name: "Grace Hopper",
          email: Email.make("grace@example.org"),
          language: "en",
          departmentId,
          subject: "Hosting",
          message: "How much is it?",
          answers: {},
        },
        [upload("a.txt", "kept on the machine")],
      );
      yield* Backups.save(inBucket(yield* addBucket));
      yield* Backups.order;
      assert.deepStrictEqual(yield* World.waiting, ["backup"]);
      yield* World.work;

      const [name] = yield* names;
      assert.isDefined(name);
      const entries = yield* unpacked(yield* Backups.copy(name ?? ""));
      const paths = Array.fromIterable(HashMap.keys(entries));
      const file = Option.getOrElse(Array.findFirst(paths, String.startsWith("attachments/")), () => "");
      const content = Option.getOrElse(HashMap.get(entries, file), () => new Uint8Array());
      assert.strictEqual(new TextDecoder().decode(content), "kept on the machine");
      const dump = Option.getOrElse(HashMap.get(entries, "database.dump"), () => new Uint8Array());
      assert.include(yield* restored(dump), "Ada Lovelace");
      assert.includeMembers(yield* tags, ["BackupsPlanned", "BackupMade", "BackupTaken"]);
    }),
  );

  test.effect("are kept for as many days as the plan says, and the newest in any case", () =>
    Effect.gen(function* () {
      const storeId = yield* addBucket;
      yield* Backups.save(inBucket(storeId));
      for (const day of ["2025-01-15", "2025-01-16", "2025-01-17", "2025-01-18"]) {
        yield* World.setDay(day);
        yield* Backups.make;
        yield* World.work;
      }
      assert.deepStrictEqual(yield* names, [
        "wsctl-20250118T120000Z.tar",
        "wsctl-20250117T120000Z.tar",
        "wsctl-20250116T120000Z.tar",
      ]);
      // They lie apart from the files of wsctl, which the daily sweep looks after.
      const objects = yield* Ref.get((yield* S3.ObjectStore).objects);
      assert.isTrue(HashMap.some(objects, (_, key) => String.includes("/wsctl/backups/wsctl-2025")(key)));
      assert.strictEqual(yield* answerOf(Backups.copy("wsctl-20250115T120000Z.tar")), "NotFound");
      assert.strictEqual(yield* answerOf(Backups.copy("wsctl-20250118T120000Z.tar/../x")), "NotFound");
      assert.lengthOf(yield* course, 3, "what is known of a copy goes with it");
      // The bucket stays while backups go there.
      assert.strictEqual(yield* answerOf(operation(Stores.remove(storeId))), "in_use");
    }),
  );

  test.effect("are missed once the last one is more than a day old, but not while they have nowhere to go", () =>
    Effect.gen(function* () {
      const told = Effect.map(inquiry(Health.state), ({ findings, vitals }) => ({
        backups: vitals.backups,
        missed: Array.filter(findings, ({ _tag }) => _tag === "BackupLate"),
      }));
      assert.deepStrictEqual(yield* told, { backups: null, missed: [] });

      yield* Backups.save(inBucket(yield* addBucket));
      assert.deepStrictEqual(yield* told, { backups: { madeAt: null }, missed: [] });
      yield* TestClock.adjust("30 hours");
      assert.deepStrictEqual(yield* told, {
        backups: { madeAt: null },
        missed: [{ _tag: "BackupLate", madeAt: null }],
      });

      const madeAt = yield* DateTime.now;
      yield* Backups.make;
      yield* TestClock.adjust("25 hours");
      assert.deepStrictEqual(yield* told, { backups: { madeAt }, missed: [] });
      yield* TestClock.adjust("5 hours");
      assert.deepStrictEqual(yield* told, { backups: { madeAt }, missed: [{ _tag: "BackupLate", madeAt }] });

      yield* Backups.save({ target: null, keepDays: 2, restoredOn: null });
      assert.deepStrictEqual(yield* told, { backups: null, missed: [] });
    }),
  );

  test.effect("go by SFTP to the server whose key wsctl knows, and which knows the key of wsctl", () =>
    Effect.gen(function* () {
      const server = yield* SftpServer;
      const sftp = (values: Partial<SftpTarget> = {}): BackupPlan => ({
        target: {
          _tag: "Sftp",
          host: HostName.make("127.0.0.1"),
          port: server.port,
          user,
          directory: "backups",
          hostKey: server.hostKey,
          ...values,
        },
        keepDays: 7,
        restoredOn: null,
      });
      // Without a key of its own, and with one that the server does not know yet.
      assert.strictEqual(yield* answerOf(Backups.save(sftp())), "backup_key_missing");
      const publicKey = yield* Backups.makeKey();
      assert.isTrue(String.startsWith("ssh-ed25519 ")(publicKey));
      World.isWith(yield* Effect.flip(Backups.save(sftp())), { reason: "Refused" });
      yield* server.authorize(publicKey);
      // Another server might stand in between.
      const other = "SHA256:47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU";
      World.isWith(yield* Effect.flip(Backups.save(sftp({ hostKey: other }))), { reason: "Refused" });
      assert.include(yield* tags, "BackupKeyMade");
      assert.notInclude(yield* tags, "BackupsPlanned");

      yield* Backups.save(sftp());
      yield* Backups.make;
      const [name] = yield* names;
      assert.isDefined(name);
      assert.isTrue(HashMap.has(yield* Ref.get(server.files), `backups/${name ?? ""}`));
      const entries = yield* unpacked(yield* Backups.copy(name ?? ""));
      assert.isTrue(HashMap.has(entries, "database.dump"));
    }),
  );

  test.effect("leave nothing on a server that is full", () =>
    Effect.gen(function* () {
      const server = yield* atServer;
      yield* server.is("full");
      World.isWith(yield* Effect.flip(Backups.make), { reason: "Refused" });
      assert.deepStrictEqual(yield* server.held, []);
    }),
  );

  test.effect("do not wait for a server that has stopped answering", () =>
    Effect.gen(function* () {
      const server = yield* atServer;
      yield* server.is("silent");
      const minutes = Effect.forever(
        Effect.andThen(TestClock.adjust("1 minute"), TestClock.withLive(Effect.sleep("20 millis"))),
      );
      World.isWith(yield* Effect.raceFirst(Effect.flip(Backups.make), minutes), { reason: "Unreachable" });
    }),
  );

  test.effect("leave no more than one unfinished file wherever the connection breaks off, until the next copy", () =>
    Effect.gen(function* () {
      const server = yield* atServer;
      yield* server.is("hangs_up_on_write");
      yield* Effect.forEach(Array.range(1, 3), () =>
        Effect.gen(function* () {
          World.isWith(yield* Effect.flip(Backups.make), { reason: "Unreachable" });
          yield* TestClock.adjust("10 minutes");
        }),
      );
      assert.lengthOf(yield* server.held, 1);
      assert.deepStrictEqual(yield* names, [], "half a copy is none");
      yield* server.is("none");
      yield* Backups.make;
      assert.deepStrictEqual(yield* server.held, ["backups/wsctl-20250115T123000Z.tar"]);
    }),
  );

  test.effect("are made once, whatever becomes of the old ones", () =>
    Effect.gen(function* () {
      const server = yield* atServer;
      const old = ["backups/wsctl-20250101T120000Z.tar", "backups/wsctl-20250102T120000Z.tar"];
      yield* Ref.update(server.files, (files) =>
        Array.reduce(old, files, (all, path) => HashMap.set(all, path, new Uint8Array([1]))),
      );
      yield* server.is("hangs_up_on_remove");
      const madeAt = yield* DateTime.now;
      const ended = yield* Effect.exit(Worker.handle({ _tag: "Backup" }, 1));
      assert.strictEqual(ended._tag, "Success", "the copy is there, so the job is done");
      assert.deepStrictEqual((yield* inquiry(Health.state)).vitals.backups, { madeAt });
      const all = [...old, "backups/wsctl-20250115T120000Z.tar"];
      assert.deepStrictEqual(yield* server.held, all);
      yield* World.work;
      assert.deepStrictEqual(yield* server.held, all);
      yield* server.is("none");
      yield* Backups.prune;
      assert.deepStrictEqual(yield* server.held, ["backups/wsctl-20250115T120000Z.tar"]);
    }),
  );

  test.effect("are read again, and are none if that is not what was written", () =>
    Effect.gen(function* () {
      const server = yield* atServer;
      yield* server.is("spoils");
      World.isWith(yield* Effect.flip(Backups.make), { reason: "Unreachable" });
      assert.deepStrictEqual(yield* server.held, [], "a wrong copy does not stay");
      yield* TestClock.adjust("1 minute");
      yield* server.is("full");
      yield* Effect.flip(Backups.make);
      assert.deepStrictEqual(yield* course, [
        { state: "failed", steps: ["dump", "connect", "write failed"] },
        { state: "failed", steps: ["dump", "connect", "write", "verify failed"] },
      ]);
      World.isWith(yield* inquiry(Backups.view), { failures: 2, madeAt: null, place: "127.0.0.1" });

      yield* TestClock.adjust("1 minute");
      yield* server.is("none");
      const madeAt = yield* DateTime.now;
      yield* Backups.make;
      assert.deepStrictEqual((yield* course)[0], { state: "verified", steps: ["dump", "connect", "write", "verify"] });
      World.isWith(yield* inquiry(Backups.view), { failures: 0, madeAt });
    }),
  );

  test.effect("tell how large they are, and of what version", () =>
    Effect.gen(function* () {
      yield* atServer;
      yield* Backups.make;
      const [run] = (yield* inquiry(Backups.runs())).entries;
      const [copy] = yield* inquiry(Backups.copies);
      assert.isDefined(run);
      assert.strictEqual(run?.name, copy?.name);
      assert.strictEqual(run?.writtenBytes, copy?.size);
      assert.isAbove(run?.databaseBytes ?? 0, 0);
      assert.strictEqual(run?.attachmentBytes, 0);
      assert.match(run?.version ?? "", /^\d+\.\d+\.\d+/u);
    }),
  );

  test.effect("that failed are no failed work any more once there is one", () =>
    Effect.gen(function* () {
      const server = yield* atServer;
      const failed = Effect.map(inquiry(Failures.list({})), ({ entries }) => Array.map(entries, ({ task }) => task));
      yield* server.is("full");
      yield* Worker.handle({ _tag: "Backup" }, 1);
      assert.deepStrictEqual(yield* failed, ["backup"]);
      yield* server.is("none");
      yield* Backups.make;
      assert.deepStrictEqual(yield* failed, []);
    }),
  );

  test.effect("are planned for a place only once it was tried, which can be done before", () =>
    Effect.gen(function* () {
      const target = { _tag: "Bucket", storeId: yield* addBucket } as const;
      const { isDown } = yield* S3.ObjectStore;
      yield* Backups.attempt(target);
      yield* Ref.set(isDown, true);
      World.isWith(yield* Effect.flip(Backups.attempt(target)), { reason: "Unreachable" });
      World.isWith(yield* inquiry(Backups.view), { target: null, place: null, nextAt: null });
      yield* Ref.set(isDown, false);
      const restoredOn = CalendarDate.make("2025-01-10");
      yield* Backups.save({ target, keepDays: 30, restoredOn });
      World.isWith(yield* inquiry(Backups.view), {
        keepDays: 30,
        restoredOn,
        place: "Backups",
        // The daily work begins at 3 o'clock.
        nextAt: DateTime.makeUnsafe("2025-01-15T03:00:00Z"),
      });
    }),
  );
});
