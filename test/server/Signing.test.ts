import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Schema, String } from "effect";

import { key, type Websites } from "#demo/Internet";
import { Delegation } from "#domain/Domains";
import { SigningInput, SigningKey } from "#domain/Signing";
import { HostName } from "#domain/Text";
import * as Management from "#server/Management";
import * as Signing from "#server/Signing";

import * as World from "../support/world.ts";

const name = HostName.make("example.com");

/** The next key of the name servers, once they no longer sign with the first alone. */
const later = SigningKey.make({ ...key, keyTag: 5_120, digest: String.repeat("0F", 32) });

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here are names.
const others = Schema.decodeSync(Delegation)(["ns1.other.example", "ns2.other.example"]);

const server = (keys: ReadonlyArray<SigningKey>) => ({ addresses: ["203.0.113.53"], keys, shows: null });

/** What the name servers of the domain sign with, and those that it could be led to. */
const saying = (own: Websites[string], other: Websites[string] = server([])) =>
  World.Outside.use(({ websites }) =>
    Ref.set(websites, {
      "ns1.example.net": own,
      "ns2.example.net": own,
      "ns1.other.example": other,
      "ns2.other.example": other,
    }),
  );

/** A domain whose name servers sign with a key. */
const held = Effect.gen(function* () {
  const { domain } = yield* World.holding();
  yield* World.atRegistrar(name, {
    nameservers: [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")],
  });
  yield* saying(server([key]));
  return domain;
});

const registered = Effect.map(World.knownAt(name), ({ keys }) => keys);

const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => ("rule" in error ? error.rule : error._tag));

layer(World.layer, { buildPerTest: true })("A domain whose name servers sign it", (test) => {
  test.effect("has their keys at its registry once that is switched on, and none once it is off", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      assert.deepStrictEqual(yield* Signing.signing(domain), { registered: [], published: [key] });
      yield* Signing.sign(domain, SigningInput.make({ keys: [key] }));
      assert.deepStrictEqual(yield* Signing.signing(domain), { registered: [key], published: [key] });
      yield* Signing.unsign(domain);
      assert.deepStrictEqual(yield* registered, []);
    }),
  );

  test.effect("goes over to another key of theirs, and is never without one on the way", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      yield* Signing.sign(domain, SigningInput.make({ keys: [key] }));
      yield* saying(server([key, later]));
      yield* Signing.sign(domain, SigningInput.make({ keys: [later] }));
      assert.deepStrictEqual(yield* registered, [later]);
      const calls = yield* World.Outside.use(({ calls: all }) => Ref.get(all));
      assert.deepStrictEqual(Array.takeRight(calls, 2), [`sign with 5120 ${name}`, `forget 41702 ${name}`]);
    }),
  );

  test.effect("gets no key with which they do not sign, as nobody would find it then", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      for (const keys of [[later], [key, later]]) {
        const wanted = Signing.sign(domain, SigningInput.make({ keys }));
        assert.strictEqual(yield* ruleOf(wanted), "domain_key_unseen");
      }
      yield* saying({ addresses: [], shows: null });
      assert.deepStrictEqual(yield* Signing.signing(domain), { registered: [], published: null });
      assert.strictEqual(yield* ruleOf(Signing.sign(domain, SigningInput.make({ keys: [key] }))), "domain_key_unseen");
      assert.deepStrictEqual(yield* registered, []);
    }),
  );

  test.effect("is only led to others that sign with one of its keys, until it is switched off", () =>
    Effect.gen(function* () {
      const domain = yield* held;
      yield* Signing.sign(domain, SigningInput.make({ keys: [key] }));
      assert.strictEqual(yield* ruleOf(Management.setNameservers(domain, others)), "domain_signed");
      // Those of the registrar are not known before the domain is led there.
      assert.strictEqual(yield* ruleOf(Management.setNameservers(domain, null)), "domain_signed");
      assert.notDeepEqual((yield* World.knownAt(name)).nameservers, others);
      yield* saying(server([key]), server([key]));
      yield* Management.setNameservers(domain, others);
      yield* Signing.unsign(domain);
      yield* Management.setNameservers(domain, null);
      assert.notDeepEqual((yield* World.knownAt(name)).nameservers, others);
    }),
  );

  test.effect("is only for whoever has it", () =>
    Effect.gen(function* () {
      const { id } = yield* held;
      const other = yield* World.addCustomer("Grace Hopper");
      const foreign = { customerId: other.id, id };
      assert.strictEqual(yield* ruleOf(Signing.signing(foreign)), "NotFound");
      assert.strictEqual(yield* ruleOf(Signing.sign(foreign, SigningInput.make({ keys: [key] }))), "NotFound");
      assert.strictEqual(yield* ruleOf(Signing.unsign(foreign)), "NotFound");
    }),
  );

  test.effect("is not offered at a registrar that cannot have its registry know keys", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({}, { registrar: "resellerclub" });
      assert.strictEqual(yield* ruleOf(Signing.signing(domain)), "module_unavailable");
      assert.strictEqual(yield* ruleOf(Signing.unsign(domain)), "module_unavailable");
    }),
  );
});
