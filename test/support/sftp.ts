/**
 * A server that takes files by SFTP, with what it holds in memory. It lets in
 * one user with the key that a test gives it, as OpenSSH does with a line of
 * `authorized_keys`, and nobody else.
 */
import type { AddressInfo } from "node:net";

import { Array, Context, Effect, HashMap, Layer, MutableHashMap, Option, Ref, Result, String } from "effect";
import { Digest } from "effect/crypto";
import { Base64 } from "effect/encoding";
import ssh2, { type Connection, type ParsedKey, type Server } from "ssh2";

declare module "ssh2" {
  interface Connection {
    /** It is there, as it is for a client, but the types do not say so. */
    setNoDelay(noDelay?: boolean): this;
  }
}

const { OPEN_MODE, STATUS_CODE } = ssh2.utils.sftp;

export const user = "backups";

/** Nothing more can be written, or the server hangs up or says nothing as soon as it is to write or to remove something. */
export type Trouble = "full" | "hangs_up_on_remove" | "hangs_up_on_write" | "none" | "silent" | "spoils";

export class SftpServer extends Context.Service<
  SftpServer,
  {
    readonly port: number;
    /** The fingerprint of its key, as `ssh-keygen -l` shows it. */
    readonly hostKey: string;
    /** The files by their paths. */
    readonly files: Ref.Ref<HashMap.HashMap<string, Uint8Array>>;
    /** Lets in whoever has the key of this line, as `authorized_keys` has it. */
    readonly authorize: (line: string) => Effect.Effect<void>;
    /** What goes wrong there. */
    readonly trouble: Ref.Ref<Trouble>;
  }
>()("wsctl/test/SftpServer") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const made = ssh2.utils.generateKeyPairSync("ed25519");
      const parsed = ssh2.utils.parseKey(made.public);
      const digest = yield* Digest.Digest;
      const hostKey = `SHA256:${Base64.encodeUnpadded(
        yield* digest.digest(Digest.sha256, parsed instanceof Error ? new Uint8Array() : parsed.getPublicSSH()),
      )}`;
      const files = yield* Ref.make(HashMap.empty<string, Uint8Array>());
      const allowed = yield* Ref.make(Option.none<ParsedKey>());
      const trouble = yield* Ref.make<Trouble>("none");
      const services = yield* Effect.context();
      const run = <A>(effect: Effect.Effect<A>) => Effect.runSyncWith(services)(effect);
      const stored = () => run(Ref.get(files));
      const isIn = (one: Trouble) => run(Ref.get(trouble)) === one;

      const serve = (client: Connection) => {
        client.on("authentication", (context) => {
          const key = run(Ref.get(allowed));
          const isAllowed =
            context.method === "publickey" &&
            context.username === user &&
            Option.exists(key, (known) => known.getPublicSSH().equals(context.key.data)) &&
            (context.signature === undefined ||
              Option.exists(key, (known) =>
                context.blob !== undefined && context.signature !== undefined
                  ? known.verify(context.blob, context.signature, context.hashAlgo)
                  : false,
              ));
          if (isAllowed) context.accept();
          else context.reject(["publickey"]);
        });
        // A client that does not trust the server breaks off, which is what a test may want to see.
        client.on("error", () => undefined);
        client.setNoDelay(true);
        client.on("ready", () =>
          client.on("session", (acceptSession) =>
            acceptSession().on("sftp", (acceptSftp) => {
              const sftp = acceptSftp();
              /** The files that are written, which are there from the moment when they are opened. */
              const writing = MutableHashMap.empty<string, string>();
              const reading = MutableHashMap.empty<string, Uint8Array>();
              /** The folders that are listed, and whether all of each was told. */
              const listing = MutableHashMap.empty<string, { readonly path: string; told: boolean }>();
              let next = 0;
              const handleOf = () => Buffer.from(`${(next += 1)}`);

              sftp.on("OPEN", (id, path, flags) => {
                const handle = handleOf();
                if ((flags & OPEN_MODE.WRITE) !== 0) {
                  if ((flags & OPEN_MODE.EXCL) !== 0 && HashMap.has(stored(), path)) {
                    return sftp.status(id, STATUS_CODE.FAILURE);
                  }
                  MutableHashMap.set(writing, handle.toString(), path);
                  run(Ref.update(files, (all) => HashMap.set(all, path, new Uint8Array())));
                  return sftp.handle(id, handle);
                }
                return Option.match(HashMap.get(stored(), path), {
                  onNone: () => sftp.status(id, STATUS_CODE.NO_SUCH_FILE),
                  onSome: (bytes) => {
                    MutableHashMap.set(reading, handle.toString(), bytes);
                    sftp.handle(id, handle);
                  },
                });
              });
              sftp.on("WRITE", (id, handle, offset, data) => {
                if (isIn("hangs_up_on_write")) return client.end();
                if (isIn("silent")) return undefined;
                if (isIn("full")) return sftp.status(id, STATUS_CODE.FAILURE);
                return Option.match(MutableHashMap.get(writing, handle.toString()), {
                  onNone: () => sftp.status(id, STATUS_CODE.FAILURE),
                  onSome: (path) => {
                    const before = Option.getOrElse(HashMap.get(stored(), path), () => new Uint8Array());
                    const bytes = new Uint8Array(Math.max(before.length, offset + data.length));
                    bytes.set(before);
                    bytes.set(data, offset);
                    if (isIn("spoils")) bytes.set([(data[0] ?? 0) ^ 1], offset);
                    run(Ref.update(files, (all) => HashMap.set(all, path, bytes)));
                    sftp.status(id, STATUS_CODE.OK);
                  },
                });
              });
              sftp.on("READ", (id, handle, offset, length) => {
                Option.match(MutableHashMap.get(reading, handle.toString()), {
                  onNone: () => sftp.status(id, STATUS_CODE.FAILURE),
                  onSome: (bytes) =>
                    offset >= bytes.length
                      ? sftp.status(id, STATUS_CODE.EOF)
                      : sftp.data(id, Buffer.from(bytes.subarray(offset, offset + length))),
                });
              });
              sftp.on("FSTAT", (id, handle) => {
                const bytes = MutableHashMap.get(reading, handle.toString());
                sftp.attrs(id, attributesOf(Option.getOrElse(bytes, () => new Uint8Array()).length));
              });
              sftp.on("CLOSE", (id, handle) => {
                const key = handle.toString();
                MutableHashMap.remove(writing, key);
                MutableHashMap.remove(reading, key);
                MutableHashMap.remove(listing, key);
                sftp.status(id, STATUS_CODE.OK);
              });
              sftp.on("REMOVE", (id, path) => {
                if (!HashMap.has(stored(), path)) return sftp.status(id, STATUS_CODE.NO_SUCH_FILE);
                if (isIn("hangs_up_on_remove")) return client.end();
                if (isIn("silent")) return undefined;
                run(Ref.update(files, HashMap.remove(path)));
                return sftp.status(id, STATUS_CODE.OK);
              });
              sftp.on("RENAME", (id, from, to) =>
                Option.match(HashMap.get(stored(), from), {
                  onNone: () => sftp.status(id, STATUS_CODE.NO_SUCH_FILE),
                  onSome: (bytes) => {
                    run(Ref.update(files, (all) => HashMap.set(HashMap.remove(all, from), to, bytes)));
                    sftp.status(id, STATUS_CODE.OK);
                  },
                }),
              );
              sftp.on("OPENDIR", (id, path) => {
                const handle = handleOf();
                MutableHashMap.set(listing, handle.toString(), { path, told: false });
                sftp.handle(id, handle);
              });
              sftp.on("READDIR", (id, handle) =>
                Option.match(MutableHashMap.get(listing, handle.toString()), {
                  onNone: () => sftp.status(id, STATUS_CODE.FAILURE),
                  onSome: (folder) => {
                    if (folder.told) return sftp.status(id, STATUS_CODE.EOF);
                    folder.told = true;
                    const within = folder.path === "." ? "" : `${folder.path}/`;
                    return sftp.name(
                      id,
                      Array.filterMap(Array.fromIterable(stored()), ([path, bytes]) => {
                        const filename = String.slice(within.length)(path);
                        return String.startsWith(within)(path) && !String.includes("/")(filename)
                          ? Result.succeed({ filename, longname: filename, attrs: attributesOf(bytes.length) })
                          : Result.failVoid;
                      }),
                    );
                  },
                }),
              );
            }),
          ),
        );
      };

      const server = yield* Effect.acquireRelease(
        Effect.callback<Server>((resume) => {
          const started = new ssh2.Server({ hostKeys: [made.private] }, serve);
          started.listen(0, "127.0.0.1", () => resume(Effect.succeed(started)));
        }),
        (running) => Effect.sync(() => running.close()),
      );
      const address: AddressInfo | string | null = server.address();
      return SftpServer.of({
        port: typeof address === "object" && address !== null ? address.port : 0,
        hostKey,
        files,
        trouble,
        authorize: (line) =>
          Ref.set(
            allowed,
            Option.liftPredicate(ssh2.utils.parseKey(line), (key): key is ParsedKey => !(key instanceof Error)),
          ),
      });
    }),
  );
}

/** A regular file of that size. When it was changed does not matter to the tests. */
const attributesOf = (size: number) => ({ mode: 0o100_600, uid: 0, gid: 0, size, atime: 0, mtime: 0 });
