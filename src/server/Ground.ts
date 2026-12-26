/** Finds out what wsctl stands on, from the machine that it runs on and from those that it speaks to. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- The files of Effect do not tell how full a disk is.
import { statfs } from "node:fs/promises";

import { Array, Cache, DateTime, Effect, FileSystem, Layer, Option, Path, Result, Schema, String } from "effect";
import { Dns, IpNetwork, NetAddress } from "effect/net";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { SqlClient } from "effect/sql";

import type { SenderRecord } from "#domain/MailAccounts";

import { type Disk, Footing, type MailServer } from "./Footing.ts";
import { Mailer, named } from "./mail/Mailer.ts";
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

/** The text of a name that begins in some way. */
const textOf = Effect.fnUntraced(function* (name: string, beginning: string) {
  const dns = yield* Dns.Dns;
  const found = yield* dns.resolve(name, "TXT").pipe(
    Effect.catchIf(
      ({ reason }) => reason === "NotFound",
      () => Effect.succeed([]),
    ),
  );
  return Option.getOrNull(
    Array.findFirst(
      Array.map(found, ({ chunks }) => Array.join(chunks, "")),
      (text) => String.startsWith(beginning)(String.toLowerCase(text)),
    ),
  );
});

/**
 * What a domain has by which mail servers tell its own mails from forged ones, or nothing if nobody could tell. The keys
 * of DKIM cannot be looked for: only a mail says under which name its key is.
 */
const records = Effect.fnUntraced(
  function* (domain: string) {
    const [spf, dmarc] = yield* Effect.all(
      [
        textOf(domain, "v=spf1"),
        Effect.forEach(upwards(domain), (above) =>
          Effect.map(textOf(`_dmarc.${above}`, "v=dmarc1"), (text) => ({ name: `_dmarc.${above}`, text })),
        ),
      ],
      { concurrency: 2 },
    );
    const inForce = Array.findFirst(dmarc, ({ text }) => text !== null);
    return Option.some<ReadonlyArray<SenderRecord>>([
      { proof: "SPF", name: domain, text: spf },
      { proof: "DMARC", ...Option.getOrElse(inForce, () => ({ name: `_dmarc.${domain}`, text: null })) },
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
        records(domain).pipe(Effect.timeoutOrElse({ duration: patience, orElse: () => Effect.succeedNone })),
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
            Effect.map((trouble): MailServer => ({ ...named(route), trouble })),
          );
    return Footing.of({
      commit: yield* commit,
      disk: diskOf(yield* Variables.dataDirectory.config),
      mailServer: yield* Effect.cachedWithTTL(mailServer, memory),
      records: (domain) => Cache.get(known, domain),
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
