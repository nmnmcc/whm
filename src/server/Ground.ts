/** Finds out what wsctl stands on, from the machine that it runs on and from those that it speaks to. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- The files of Effect do not tell how full a disk is.
import { statfs } from "node:fs/promises";

import { Array, Cache, DateTime, Effect, FileSystem, Layer, Option, Path, Result, Schema, String } from "effect";
import { Dns, IpNetwork, NetAddress } from "effect/net";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { SqlClient } from "effect/sql";

import type { SenderProof } from "#domain/Health";

import { type Disk, Footing, type MailServer } from "./Footing.ts";
import { Mailer } from "./mail/Mailer.ts";
import { routeOfEnvironment } from "./mail/Smtp.ts";
import * as Variables from "./Variables.ts";

/** What others are asked is asked anew after this time. */
const memory = "5 minutes";
/** Somebody waits for the answer, so whoever does not answer in this time counts as silent. */
const patience = "3 seconds";

/** What is free for wsctl itself. Some disks keep a part for the administrator of the machine. */
const diskOf = (directory: string) =>
  Effect.tryPromise({ try: () => statfs(directory), catch: () => null }).pipe(
    Effect.map(({ bavail, bfree, blocks, bsize }): Disk | null => ({
      free: bavail * bsize,
      size: (blocks - bfree + bavail) * bsize,
    })),
    // As long as the directory is not there, nothing can be told of its disk.
    Effect.orElseSucceed(() => null),
  );

/** A name and all those above it, as mail servers go up from a name that has no DMARC of its own. */
const upwards = (domain: string): ReadonlyArray<string> => {
  const labels = String.split(domain, ".");
  return Array.map(Array.range(0, Math.max(0, labels.length - 2)), (above) =>
    Array.join(Array.drop(labels, above), "."),
  );
};

/** Whether a name has a text that begins in some way. */
const hasText = Effect.fnUntraced(function* (name: string, beginning: string) {
  const dns = yield* Dns.Dns;
  return yield* dns.resolve(name, "TXT").pipe(
    Effect.map(Array.some(({ chunks }) => String.startsWith(beginning)(String.toLowerCase(Array.join(chunks, ""))))),
    Effect.catchIf(
      ({ reason }) => reason === "NotFound",
      () => Effect.succeed(false),
    ),
  );
});

/**
 * What a domain lacks by which mail servers tell its own mails from forged ones, or nothing if nobody could tell. The
 * keys of DKIM cannot be looked for: only a mail says under which name its key is.
 */
const lacking = Effect.fnUntraced(
  function* (domain: string) {
    const [hasSpf, hasDmarc] = yield* Effect.all(
      [
        hasText(domain, "v=spf1"),
        Effect.map(
          Effect.findFirst(upwards(domain), (name) => hasText(`_dmarc.${name}`, "v=dmarc1")),
          Option.isSome,
        ),
      ],
      { concurrency: 2 },
    );
    return Option.some<ReadonlyArray<SenderProof>>([
      ...(hasSpf ? [] : ["SPF" as const]),
      ...(hasDmarc ? [] : ["DMARC" as const]),
    ]);
  },
  Effect.catchTag("DnsError", () => Effect.succeedNone),
);

/** The commit of the source that runs, if it lies in a repository. */
export const commit = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* path.fromFileUrl(new URL("../..", import.meta.url));
  if (!(yield* files.exists(path.join(root, ".git")))) return null;
  // The source belongs to somebody else than wsctl, as a rule. Git does not even read such a repository unasked.
  const asked = ChildProcess.make("git", ["-c", `safe.directory=${path.resolve(root)}`, "rev-parse", "HEAD"], {
    cwd: root,
    stderr: "ignore",
  });
  const said = String.trim(yield* spawner.string(asked));
  return /^[0-9a-f]{40,64}$/.test(said) ? said : null;
}).pipe(Effect.orElseSucceed(() => null));

/** The addresses of one's own machine, as they are when a web server on it asks. */
const ownAddresses = Array.map(["127.0.0.1", "::1"], NetAddress.ipFromStringUnsafe);

const isOwn = (host: string): boolean =>
  host === "localhost" ||
  Result.match(NetAddress.ipFromString(host), { onFailure: () => false, onSuccess: NetAddress.isLoopback });

/**
 * Whether wsctl believes the web server in front of it, which there must be where the public address has HTTPS. If only
 * this machine reaches wsctl, that web server is on it.
 */
export const isProxyKnown = (url: URL, host: string, trusted: ReadonlyArray<IpNetwork.IpNetwork>): boolean | null =>
  url.protocol === "https:"
    ? isOwn(host)
      ? Array.some(trusted, (network) => Array.some(ownAddresses, (address) => IpNetwork.contains(network, address)))
      : Array.isReadonlyArrayNonEmpty(trusted)
    : null;

const Clock = Schema.Tuple([Schema.Struct({ now: Schema.DateTimeUtcFromMillis })]);

export const layer = Layer.effect(
  Footing,
  Effect.gen(function* () {
    const mailer = yield* Mailer;
    const sql = yield* SqlClient.SqlClient;
    const route = yield* routeOfEnvironment;
    const known = yield* Cache.make({
      lookup: (domain: string) =>
        lacking(domain).pipe(Effect.timeoutOrElse({ duration: patience, orElse: () => Effect.succeedNone })),
      capacity: 100,
      timeToLive: memory,
    });
    const mailServer =
      route === null
        ? Effect.succeed(null)
        : mailer.check(route).pipe(
            Effect.as(null),
            Effect.catchTag("ModuleError", ({ detail }) => Effect.succeed(detail)),
            Effect.timeoutOrElse({ duration: patience, orElse: () => Effect.succeed("no answer") }),
            Effect.map((trouble): MailServer => ({
              address: `${route.login.hostname}:${route.login.port}`,
              from: route.from,
              trouble,
            })),
          );
    return Footing.of({
      commit: yield* commit,
      disk: diskOf(yield* Variables.dataDirectory.config),
      mailServer: yield* Effect.cachedWithTTL(mailServer, memory),
      lacking: (domain) => Cache.get(known, domain),
      isProxyKnown: isProxyKnown(
        yield* Variables.url.config,
        yield* Variables.host.config,
        yield* Variables.trustedProxies.config,
      ),
      clockLead: Effect.gen(function* () {
        const before = yield* DateTime.now;
        const [{ now }] = yield* sql`select floor(extract(epoch from clock_timestamp()) * 1000)::float8 as now`.pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Clock)),
          Effect.orDie,
        );
        const after = yield* DateTime.now;
        const [here, there] = [(before.epochMilliseconds + after.epochMilliseconds) / 2, now.epochMilliseconds];
        return (there - here) / 1000;
      }),
    });
  }),
);
