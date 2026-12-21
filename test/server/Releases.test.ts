import { assert, describe, it, layer } from "@effect/vitest";
import { Context, DateTime, Effect, Exit, Layer, Option } from "effect";

import { isNewer, type Version, versionOf } from "#domain/Releases";
import { Changes } from "#server/database/Changes";
import { Http } from "#server/modules/Http";
import * as Releases from "#server/Releases";

import { simulate } from "../support/http.ts";
import * as World from "../support/world.ts";

const published = "2027-01-05T10:00:00Z";

/** The newest release as GitHub would tell of it, and what was asked. */
const ask = (status: number, body: string) =>
  Effect.gen(function* () {
    const { http, received } = yield* simulate(() => ({ status, body }));
    const services = yield* Layer.build(http);
    const found = yield* Effect.exit(Effect.provideService(Releases.asked, Http, Context.get(services, Http)));
    return { found, received: yield* received };
  });

/** What is newer, if the repository told of a release with this tag. */
const newerThan = (tag: string) =>
  Effect.provideService(Releases.newer, Releases.Releases, {
    newest: Effect.succeed(
      Option.map(versionOf(tag), (version) => ({ tag, version, publishedAt: DateTime.makeUnsafe(published) })),
    ),
  });

const zero: Version = { major: 0, minor: 0, patch: 0 };
const of = (tag: string) => Option.getOrElse(versionOf(tag), () => zero);

describe("Versions", () => {
  it("are named by tags with a v before them or without, and compared by their numbers", () => {
    assert.deepStrictEqual(versionOf("v1.10.0"), Option.some({ major: 1, minor: 10, patch: 0 }));
    assert.deepStrictEqual(versionOf("0.2.3"), Option.some({ major: 0, minor: 2, patch: 3 }));
    for (const tag of ["nightly", "v1.2", "v1.2.3-rc.1", "v01.2.3", "1.2.3.4"]) {
      assert.isTrue(Option.isNone(versionOf(tag)), tag);
    }
    assert.isTrue(isNewer(of("1.10.0"), of("1.9.9")));
    assert.isTrue(isNewer(of("0.2.0"), of("0.1.12")));
    assert.isFalse(isNewer(of("0.1.0"), of("0.1.0")));
    assert.isFalse(isNewer(of("0.9.0"), of("1.0.0")));
  });
});

layer(World.layer, { buildPerTest: true })("Releases", (test) => {
  test.effect("are asked of the repository on GitHub, and there is none before the first", () =>
    Effect.gen(function* () {
      const none = yield* ask(404, `{"message":"Not Found"}`);
      assert.deepStrictEqual(none.found, Exit.succeed(Option.none()));
      const [request] = none.received;
      assert.strictEqual(request?.url.href, "https://api.github.com/repos/nmnmcc/wsctl/releases/latest");
      assert.isTrue(request?.isVerified);

      const one = yield* ask(200, `{"tag_name":"v0.2.0","published_at":"${published}","draft":false}`);
      assert.deepStrictEqual(
        one.found,
        Exit.succeed(
          Option.some({
            tag: "v0.2.0",
            version: { major: 0, minor: 2, patch: 0 },
            publishedAt: DateTime.makeUnsafe(published),
          }),
        ),
      );
      const odd = yield* ask(200, `{"tag_name":"nightly","published_at":"${published}"}`);
      assert.deepStrictEqual(odd.found, Exit.succeed(Option.none()));
      assert.isTrue(Exit.isFailure((yield* ask(502, "Bad gateway")).found));
      assert.isTrue(Exit.isFailure((yield* ask(200, "<html>")).found));
    }),
  );

  test.effect("are not asked for at all while the operator does not want it", () =>
    Effect.gen(function* () {
      const { http, received } = yield* simulate(() => ({ status: 404, body: "" }));
      const services = yield* Layer.build(http);
      const looking = Effect.provideService(Releases.look, Http, Context.get(services, Http));
      yield* World.setRules({ askForReleases: false });
      assert.isTrue(Option.isNone(yield* looking));
      assert.lengthOf(yield* received, 0);
      yield* World.setRules({ askForReleases: true });
      yield* looking;
      assert.lengthOf(yield* received, 1);
    }),
  );

  test.effect("are told of only when newer than what runs, and that is never kept as an answer", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* newerThan("v0.2.0"), {
        version: "0.2.0",
        running: "0.1.0",
        address: "https://github.com/nmnmcc/wsctl/releases/tag/v0.2.0",
        publishedAt: DateTime.makeUnsafe(published),
      });
      for (const tag of ["v0.1.0", "v0.0.9", "nightly"]) assert.isNull(yield* newerThan(tag), tag);
      assert.isNull(yield* Releases.newer);

      const changes = Context.get(yield* Layer.build(Changes.layer), Changes);
      const [, evidence] = yield* changes.witnessed(yield* changes.now, newerThan("v0.2.0"));
      assert.isTrue(Option.isNone(evidence));
    }),
  );
});
