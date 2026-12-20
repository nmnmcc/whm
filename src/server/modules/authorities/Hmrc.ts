/**
 * His Majesty's Revenue and Customs, which knows the numbers of the United
 * Kingdom. It lets only registered programs ask.
 *
 * @see https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-registered-companies-api/2.0
 */
import { Array, Effect, Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import type { AuthoritySettings } from "#domain/Modules";
import type { VatNumber } from "#domain/TaxId";
import { CountryCode } from "#domain/Text";

import { Access, authorized } from "../Access.ts";
import { type AuthorityDriver, define, type Finding, notFound } from "../Authority.ts";
import { type Answer, exchange, Http, isSuccess, json } from "../Http.ts";
import { type ModuleError, refused, unreachable } from "../ModuleError.ts";

type Settings = AuthoritySettings<"hmrc">;

const baseOf = ({ sandbox }: Pick<Settings, "sandbox">): string =>
  sandbox ? "https://test-api.service.hmrc.gov.uk" : "https://api.service.hmrc.gov.uk";

const Found = Schema.Struct({
  target: Schema.Struct({
    name: Schema.String,
    address: Schema.Struct({ line1: Schema.String, postcode: Schema.String, countryCode: Schema.String }),
  }),
  consultationNumber: Schema.optionalKey(Schema.String),
});

/** A number that nobody has. Who may not ask learns that before the answer. */
const nobodys: VatNumber = {
  text: "GB000000000",
  prefix: "GB",
  digits: "000000000",
  country: CountryCode.make("GB"),
  authority: "hmrc",
};

/** Why a question was not answered. The token and the question are refused in different words. */
const Failure = Schema.Union([
  Schema.Struct({ code: Schema.String, message: Schema.String }),
  Schema.Struct({ error: Schema.String, error_description: Schema.optionalKey(Schema.String) }),
]);

const explained = Effect.fnUntraced(function* (answer: Answer) {
  const failure = yield* json(Failure)(answer);
  const detail =
    "code" in failure ? `${failure.code}: ${failure.message}` : (failure.error_description ?? failure.error);
  return yield* answer.status === 429 || answer.status >= 500 ? unreachable(detail) : refused(detail);
});

export const hmrc: Effect.Effect<AuthorityDriver, never, Http> = Effect.gen(function* () {
  const { verifying: client } = yield* Http;

  const send = yield* authorized(client, (settings: Settings) =>
    exchange(
      client,
      HttpClientRequest.post(`${baseOf(settings)}/oauth/token`).pipe(
        HttpClientRequest.bodyUrlParams({
          grant_type: "client_credentials",
          client_id: settings.clientId,
          client_secret: Redacted.value(settings.clientSecret),
          scope: "read:vat",
        }),
      ),
    ).pipe(Effect.flatMap((answer) => (isSuccess(answer) ? json(Access)(answer) : explained(answer)))),
  );

  return define("hmrc", (settings) => {
    const check = (number: VatNumber, asker: VatNumber | null): Effect.Effect<Finding, ModuleError> =>
      Effect.gen(function* () {
        const path = Array.join([number.digits, ...(asker === null ? [] : [asker.digits])], "/");
        const answer = yield* send(
          settings,
          HttpClientRequest.get(`${baseOf(settings)}/organisations/vat/check-vat-number/lookup/${path}`).pipe(
            HttpClientRequest.setHeader("Accept", "application/vnd.hmrc.2.0+json"),
          ),
        );
        if (isSuccess(answer)) {
          const { consultationNumber = "", target } = yield* json(Found)(answer);
          const { countryCode, line1, postcode } = target.address;
          return {
            isValid: true,
            name: target.name,
            address: Array.join([line1, postcode, countryCode], "\n"),
            reference: consultationNumber,
          };
        }
        if (answer.status === 404) return notFound;
        // It does not say which of both numbers is wrong. Asked without that of the operator, it means the other one.
        if (answer.status === 400 || answer.status === 403) {
          if (asker !== null) return yield* check(number, null);
          if (answer.status === 400) return notFound;
        }
        return yield* explained(answer);
      });
    return { check, trial: Effect.asVoid(check(nobodys, null)) };
  });
});
