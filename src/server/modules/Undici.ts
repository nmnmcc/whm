/** The clients that drivers speak through, on the network. */
import { lookup, type LookupAddress } from "node:dns";
import { isIP, type LookupFunction } from "node:net";

import { NodeHttpClient } from "@effect/platform-node";
import Undici, { type Agent, type buildConnector } from "@effect/platform-node/Undici";
import { Array, Context, Data, Effect, Layer, Option } from "effect";
import { HttpClient } from "effect/http";

import { beyond } from "../database/Changes.ts";
import { Reach } from "../security/Reach.ts";
import { Http } from "./Http.ts";

// Fresh, as a client that was built before for another purpose would otherwise stand in for another.
const clientOf = (connect: NonNullable<Agent.Options["connect"]>) =>
  Effect.map(Layer.build(Layer.fresh(NodeHttpClient.layerUndiciOptions({ connect }))), (services) =>
    HttpClient.mapRequestEffect(Context.get(services, HttpClient.HttpClient), (request) => Effect.as(beyond, request)),
  );

/** Why there is no connection, in the place where Node.js has its codes. */
class Barred extends Data.TaggedError("Barred") {
  readonly code = "the address is not one that wsctl goes to";
}

/**
 * Connects only to where `Reach` admits. It looks at the very address that
 * the connection is made to, since a name may stand for another one by then.
 */
const guarded = ({ admits }: Reach["Service"]): buildConnector.connector => {
  const lookingUp =
    (isEncrypted: boolean): LookupFunction =>
    (hostname, options, callback) => {
      lookup(hostname, { ...options, all: true }, (error, found: ReadonlyArray<LookupAddress>) => {
        const admitted = Array.filter(found ?? [], ({ address }) => admits(address, isEncrypted));
        Option.match(Array.head(admitted), {
          onNone: () => {
            callback(error ?? new Barred(), [], 0);
          },
          onSome: ({ address, family }) => {
            if (options.all === true) callback(null, admitted);
            else callback(null, address, family);
          },
        });
      });
    };
  const connectors = {
    open: Undici.buildConnector({ lookup: lookingUp(false) }),
    encrypted: Undici.buildConnector({ lookup: lookingUp(true) }),
  };
  return (options, callback) => {
    const isEncrypted = options.protocol === "https:";
    // What is an address already is not looked up.
    if (isIP(options.hostname) !== 0 && !admits(options.hostname, isEncrypted)) callback(new Barred(), null);
    else connectors[isEncrypted ? "encrypted" : "open"](options, callback);
  };
};

export const layer = Layer.effect(
  Http,
  Effect.gen(function* () {
    return Http.of({
      verifying: yield* clientOf({ rejectUnauthorized: true }),
      trusting: yield* clientOf({ rejectUnauthorized: false }),
      outward: yield* clientOf(guarded(yield* Reach)),
    });
  }),
);
