/**
 * VIES, in which the European Commission passes questions about numbers on to
 * the member states. Each of them is away now and then, which says nothing
 * about a number.
 *
 * @see https://ec.europa.eu/taxation_customs/vies/#/technical-information
 */
import { Authority, Failure, Http } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, pipe, Schema, String, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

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

/** The prefixes of the member states, of which Greece writes EL, and of Northern Ireland. */
const prefixes = [...Array.map(Authority.memberStates, (country) => (country === "GR" ? "EL" : country)), "XI"];

const open = Effect.gen(function* () {
  const { verifying: client } = yield* Http.Http;

  const check = (
    number: Authority.VatNumber,
    asker: Authority.VatNumber | null,
  ): Effect.Effect<Authority.Finding, Failure.ModuleError> =>
    Effect.gen(function* () {
      const question = HttpClientRequest.post(address).pipe(
        HttpClientRequest.bodyJsonUnsafe({
          countryCode: number.prefix,
          vatNumber: number.digits,
          ...(asker === null ? {} : { requesterMemberStateCode: asker.prefix, requesterNumber: asker.digits }),
        }),
      );
      const reply = yield* Effect.flatMap(Http.exchange(client, question), Http.json(Reply));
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
      if (error === "INVALID_INPUT") return Authority.notFound;
      // The number of the operator is wrong. Whether the other one is right can still be told, only without a proof.
      if (error === "INVALID_REQUESTER_INFO" && asker !== null) return yield* check(number, null);
      return yield* Failure.unreachable(String.isNonEmpty(error) ? error : "VIES does not say what is wrong.");
    });

  return { check };
});

export const vies = Authority.make({ settings: Schema.Struct({}), prefixes, open: () => open });
