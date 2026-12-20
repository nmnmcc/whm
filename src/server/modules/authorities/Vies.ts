/**
 * VIES, in which the European Commission passes questions about numbers on to
 * the member states. Each of them is away now and then, which says nothing
 * about a number.
 *
 * @see https://ec.europa.eu/taxation_customs/vies/#/technical-information
 */
import { Array, Effect, Option, pipe, Schema, String, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

import type { VatNumber } from "#domain/TaxId";

import { type AuthorityDriver, define, type Finding, notFound } from "../Authority.ts";
import { exchange, Http, json } from "../Http.ts";
import { type ModuleError, unreachable } from "../ModuleError.ts";

const address = "https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number";

/** Some states do not tell names and addresses. They send a line instead. */
const telling = (text: string): string => (/^-*$/.test(text) ? "" : text);

const Found = Schema.Struct({
  valid: Schema.Boolean,
  name: Schema.String,
  address: Schema.String,
  requestIdentifier: Schema.String,
});

const Problem = Schema.Struct({
  actionSucceed: Schema.Literal(false),
  errorWrappers: Schema.Array(Schema.Struct({ error: Schema.String })),
});

const Reply = Schema.Union([Found, Problem]);

export const vies: Effect.Effect<AuthorityDriver, never, Http> = Effect.gen(function* () {
  const { verifying: client } = yield* Http;

  const check = (number: VatNumber, asker: VatNumber | null): Effect.Effect<Finding, ModuleError> =>
    Effect.gen(function* () {
      const question = HttpClientRequest.post(address).pipe(
        HttpClientRequest.bodyJsonUnsafe({
          countryCode: number.prefix,
          vatNumber: number.digits,
          ...(asker === null ? {} : { requesterMemberStateCode: asker.prefix, requesterNumber: asker.digits }),
        }),
      );
      const reply = yield* Effect.flatMap(exchange(client, question), json(Reply));
      if ("valid" in reply) {
        return {
          isValid: reply.valid,
          name: telling(reply.name),
          address: telling(reply.address),
          reference: reply.requestIdentifier,
        };
      }
      const error = pipe(
        Array.head(reply.errorWrappers),
        Option.match({ onNone: () => "", onSome: Struct.get("error") }),
      );
      if (error === "INVALID_INPUT") return notFound;
      // The number of the operator is wrong. Whether the other one is right can still be told, only without a proof.
      if (error === "INVALID_REQUESTER_INFO" && asker !== null) return yield* check(number, null);
      return yield* unreachable(String.isNonEmpty(error) ? error : "VIES does not say what is wrong.");
    });

  return define("vies", () => ({ check }));
});
