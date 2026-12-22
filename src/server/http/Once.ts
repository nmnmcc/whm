/**
 * Lets a program ask again for what it got no answer to. It gives what it asks
 * for a key of its own, in the header `Idempotency-Key`, and sends the same one
 * when it asks again. The first change that a call makes notes the key in the
 * same transaction, so that no other call with it changes anything, and all of
 * them get the answer of the first.
 */
import { and, eq, sql } from "drizzle-orm";
import { Array, Context, Effect, Exit, Predicate, Redacted, Schedule, Schema, String, type Types } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Cookies, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiError } from "effect/http-api";

import { Denial, Refused, Reused } from "#domain/Errors";

import { Database, Writer } from "../database/Database.ts";
import { keptCalls } from "../database/schema/index.ts";
import { Claim, first } from "../Operation.ts";
import { isSame } from "../security/Sameness.ts";
import * as Tokens from "../security/Tokens.ts";
import { Vault } from "../security/Vault.ts";
import { denying, isDenial } from "./Protocol.ts";

const header = "idempotency-key";

/** What can stand in a header as it is, and is not too long to be kept. */
const isKey = Schema.is(Schema.String.check(Schema.isPattern(/^[\x21-\x7E]{1,255}$/u)));

/** What came of a call. */
const Kept = Schema.TaggedUnion({
  Answer: {
    status: Schema.Int,
    headers: Schema.Record(Schema.String, Schema.String),
    cookies: Schema.Array(Schema.String),
    body: Schema.Uint8Array,
  },
  Denied: { denial: Denial },
});
type Kept = typeof Kept.Type;
const KeptText = Schema.fromJsonString(Schema.toCodecJson(Kept));

/** Another call with the key was faster. It is a defect, as no operation has to know of it, and it ends here. */
class Taken extends Schema.TaggedError<Taken, { readonly brand: unique symbol }>()("Taken", {}) {}
const isTaken = Schema.is(Taken);

const isWaiting = (error: unknown) => Schema.is(Refused)(error) && error.rule === "in_progress";

/** How long a call waits for the answer of one that came before. */
const patience = { while: isWaiting, times: 50, schedule: Schedule.spaced("200 millis") };

const badKey = (message: string) =>
  new HttpApiError.BadRequestProblem({
    detail: "The header Idempotency-Key cannot be used like this.",
    errors: [{ path: ["headers", header], message }],
  });

/** The key that a request has, if it is one that changes something each time. */
const keyOf = Effect.gen(function* () {
  const { headers, method } = yield* HttpServerRequest.HttpServerRequest;
  const key = headers[header];
  if (method !== "POST" || key === undefined) return null;
  return isKey(key) ? key : yield* badKey("A key has 1 to 255 characters without spaces.");
});

/** Refuses a key where nobody could tell whose it is. The answer to one stranger is not for another. */
export const byStranger = Effect.flatMap(keyOf, (key) =>
  Predicate.isNull(key)
    ? Effect.void
    : badKey("wsctl keeps answers only for who is signed in or has a key of the API. Leave the header out."),
);

/**
 * By what a request is known again. The files of a form are not a part of it,
 * as they are only read when it is clear that they may be sent.
 */
const contentOf = Effect.gen(function* () {
  const { headers, text, url } = yield* HttpServerRequest.HttpServerRequest;
  const isForm = String.startsWith("multipart/")(headers["content-type"] ?? "");
  const body = yield* isForm ? Effect.succeed("") : text;
  return Redacted.make(`${url}\n${body}`);
});

const answerOf = ({ body, cookies, headers, status }: Extract<Kept, { readonly _tag: "Answer" }>) => {
  const options = {
    status,
    headers: { ...headers, "idempotent-replayed": "true" },
    cookies: Cookies.fromSetCookie(cookies),
  };
  return body.length === 0
    ? HttpServerResponse.empty(options)
    : HttpServerResponse.uint8Array(body, { ...options, contentType: headers["content-type"] ?? "" });
};

type Services = Database | Digest.Digest | SecureRandom.SecureRandom | Vault;

/** Runs a call of somebody, whom their token or the ID of their key stands for, unless they have made it before. */
export const once = Effect.map(
  Effect.map(Effect.context<Services>(), Context.pick(Database, Digest.Digest, SecureRandom.SecureRandom, Vault)),
  (services) =>
    <R>(
      somebody: Redacted.Redacted,
      httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, R>,
    ) =>
      Effect.gen(function* () {
        const key = yield* keyOf;
        // A body that cannot be read is refused by the call itself.
        const content = yield* Effect.exit(contentOf);
        if (Predicate.isNull(key) || Exit.isFailure(content)) return yield* httpEffect;

        const { read, transaction } = yield* Database;
        const vault = yield* Vault;
        const holder = yield* SecureRandom.SecureRandom.use((random) => random.uuidV4());
        const [caller, fingerprint] = yield* Effect.all([Tokens.digestOf(somebody), Tokens.digestOf(content.value)]);
        const same = and(eq(keptCalls.caller, caller), eq(keptCalls.key, key));
        const earlier = first(read.select().from(keptCalls).where(same)).pipe(Effect.orDie);

        const answered = Effect.gen(function* () {
          const found = yield* earlier;
          if (found !== undefined && !isSame(found.fingerprint, fingerprint)) return yield* new Reused();
          if (Predicate.isNullish(found?.answer)) return yield* new Refused({ rule: "in_progress" });
          const text = Redacted.value(yield* vault.open("call", found.answer));
          return yield* Effect.orDie(Schema.decodeEffect(KeptText)(text));
        }).pipe(
          Effect.retry(patience),
          Effect.flatMap((kept) => (kept._tag === "Answer" ? Effect.succeed(answerOf(kept)) : denying(kept.denial))),
        );
        if ((yield* earlier) !== undefined) return yield* answered;

        const claim = Writer.use((writer) =>
          writer
            .insert(keptCalls)
            .values({ caller, key, fingerprint, holder, begunAt: sql`now()` })
            .onConflictDoUpdate({
              target: [keptCalls.caller, keptCalls.key],
              set: { holder },
              setWhere: eq(keptCalls.holder, holder),
            })
            .returning({ holder: keptCalls.holder }),
        ).pipe(Effect.flatMap((own) => (Array.isReadonlyArrayEmpty(own) ? Effect.die(new Taken()) : Effect.void)));

        /** Nothing is kept of a call that has changed nothing. It can be made again. */
        const keep = (kept: Kept) =>
          Schema.encodeEffect(KeptText)(kept).pipe(
            Effect.flatMap((text) => vault.seal("call", Redacted.make(text))),
            Effect.flatMap((answer) =>
              transaction(
                Writer.use((writer) =>
                  writer
                    .update(keptCalls)
                    .set({ answer })
                    .where(and(same, eq(keptCalls.holder, holder))),
                ),
              ),
            ),
            // What was asked for is done, whether or not the answer can be kept.
            Effect.catchCause((cause) => Effect.logError("The answer to a call could not be kept", cause)),
          );

        return yield* httpEffect.pipe(
          Effect.provideService(Claim, claim),
          Effect.tap((response) =>
            Effect.flatMap(
              Effect.promise(() => HttpServerResponse.toWeb(response).arrayBuffer()),
              (body) =>
                keep({
                  _tag: "Answer",
                  status: response.status,
                  headers: response.headers,
                  cookies: Cookies.toSetCookieHeaders(response.cookies),
                  body: new Uint8Array(body),
                }),
            ),
          ),
          Effect.tapError((error: unknown) =>
            isDenial(error) ? keep({ _tag: "Denied", denial: error }) : Effect.void,
          ),
          // Whoever asked may have gone meanwhile. They will ask again what came of it.
          Effect.uninterruptible,
          Effect.catchDefect((defect) => (isTaken(defect) ? answered : Effect.die(defect))),
        );
      }).pipe(Effect.provideContext(services)),
);
