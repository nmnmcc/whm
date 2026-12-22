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

import type { BackupPlan, SftpTarget } from "#domain/Backups";
import type { StoreId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import * as Backups from "#server/Backups";
import { Database } from "#server/database/Database";
import * as Health from "#server/Health";
import { inquiry, operation } from "#server/Operation";
import * as Stores from "#server/stores/Stores";
import * as Support from "#server/Support";

import * as TestDatabase from "../support/database.ts";
import { addDepartment, answerOf, upload } from "../support/desk.ts";
import * as S3 from "../support/s3.ts";
import { SftpServer, user } from "../support/sftp.ts";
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

const inBucket = (storeId: StoreId): BackupPlan => ({ target: { _tag: "Bucket", storeId }, keepDays: 2 });

const names = Effect.map(inquiry(Backups.copies), Array.map(Struct.get("name")));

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
          priority: "low",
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

      yield* Backups.save({ target: null, keepDays: 2 });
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
});
