/**
 * Whether a newer release of wsctl is out, as its repository on GitHub tells.
 * It is asked once a day by each process that serves, never while someone
 * waits, and only while the operator wants it. What it said is not in the
 * database: an answer that shows it is not kept. Updating is left to whoever
 * runs the installation.
 */
import { Context, Duration, Effect, Layer, Option, Ref, Schedule, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import * as Outgoing from "#domain/Outgoing";
import { isNewer, type NewRelease, versionOf } from "#domain/Releases";

import packageJson from "../../package.json" with { type: "json" };
import { beyond } from "./database/Changes.ts";
import { exchange, Http, isSuccess, json } from "./modules/Http.ts";
import { unreachable } from "./modules/ModuleError.ts";
import { office } from "./Operation.ts";
import { ownSource } from "./Variables.ts";

/** What GitHub says of the newest release that is neither a draft nor a test. */
const Latest = Schema.Struct({ tag_name: Schema.String, published_at: Schema.DateTimeUtcFromString });

/** The newest release, if there is one and its tag names a version. */
export const asked = Effect.gen(function* () {
  const { verifying } = yield* Http;
  const answer = yield* exchange(
    verifying,
    HttpClientRequest.get(new URL(`/repos${ownSource.pathname}/releases/latest`, Outgoing.releases)).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.setHeaders({ "user-agent": "wsctl", "x-github-api-version": "2022-11-28" }),
    ),
  );
  // Until the first release, there is none.
  if (answer.status === 404) return Option.none();
  if (!isSuccess(answer)) return yield* unreachable(`GitHub answered with status ${answer.status}.`);
  const { published_at: publishedAt, tag_name: tag } = yield* json(Latest)(answer);
  return Option.map(versionOf(tag), (version) => ({ tag, version, publishedAt }));
}).pipe(Effect.withSpan("Releases.asked"));

type Found = Effect.Success<typeof asked>;

/** Asks if the operator wants it, which is looked at each time. Otherwise there is nothing to tell of. */
export const look = Effect.flatMap(office, ({ settings }) => (settings.askForReleases ? asked : Effect.succeedNone));

export class Releases extends Context.Service<Releases, { readonly newest: Effect.Effect<Found> }>()(
  "wsctl/server/Releases",
) {
  /** Looks at once and then every day. What could not be asked leaves what was known before. */
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const newest = yield* Ref.make<Found>(Option.none());
      yield* Effect.flatMap(look, (found) => Ref.set(newest, found)).pipe(
        Effect.catchTag("ModuleError", ({ detail }) => Effect.logWarning("GitHub could not tell of releases", detail)),
        Effect.repeat(Schedule.spaced(Duration.days(1))),
        Effect.forkScoped,
      );
      return { newest: Ref.get(newest) };
    }),
  );

  /** Where nothing outside is asked. */
  static readonly none = Layer.succeed(this, { newest: Effect.succeedNone });
}

const running = packageJson.version;

/** The newest release, if it is newer than what runs here. */
export const newer: Effect.Effect<NewRelease | null, never, Releases> = Effect.gen(function* () {
  yield* beyond;
  const newest = yield* Releases.use((releases) => releases.newest);
  return Option.getOrNull(
    Option.flatMap(
      Option.all({ release: newest, own: versionOf(running) }),
      ({ own, release: { publishedAt, tag, version } }) =>
        isNewer(version, own)
          ? Option.some({
              version: `${version.major}.${version.minor}.${version.patch}`,
              running,
              address: new URL(`${ownSource.pathname}/releases/tag/${tag}`, ownSource).href,
              publishedAt,
            })
          : Option.none(),
    ),
  );
});
