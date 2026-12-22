/**
 * His Majesty's Revenue and Customs, which knows the numbers of the United
 * Kingdom. It lets only registered programs ask.
 *
 * @see https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-registered-companies-api/2.0
 */
import { Authority, Domain, Failure, Http, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Redacted, Schema } from "effect";
import { type HttpClient, HttpClientRequest } from "effect/http";

const Settings = Schema.Struct({ clientId: Setting.Line, sandbox: Setting.Flag, clientSecret: Setting.Secret });
type Settings = typeof Settings.Type;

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
const nobodys: Authority.VatNumber = {
  text: "GB000000000",
  prefix: "GB",
  digits: "000000000",
  country: Domain.CountryCode.make("GB"),
};

/** Why a question was not answered. The token and the question are refused in different words. */
const Problem = Schema.Union([
  Schema.Struct({ code: Schema.String, message: Schema.String }),
  Schema.Struct({ error: Schema.String, error_description: Schema.optionalKey(Schema.String) }),
]);

const explained = Effect.fnUntraced(function* (answer: Http.Answer) {
  const problem = yield* Http.json(Problem)(answer);
  const detail =
    "code" in problem ? `${problem.code}: ${problem.message}` : (problem.error_description ?? problem.error);
  return yield* answer.status === 429 || answer.status >= 500 ? Failure.unreachable(detail) : Failure.refused(detail);
});

/** Asks for a token of the application in the settings. */
const grantWith = (client: HttpClient.HttpClient) => (settings: Settings) =>
  Http.exchange(
    client,
    HttpClientRequest.post(`${baseOf(settings)}/oauth/token`).pipe(
      HttpClientRequest.bodyUrlParams({
        grant_type: "client_credentials",
        client_id: settings.clientId,
        client_secret: Redacted.value(settings.clientSecret),
        scope: "read:vat",
      }),
    ),
  ).pipe(Effect.flatMap((answer) => (Http.isSuccess(answer) ? Http.json(Http.Access)(answer) : explained(answer))));

/** Sends a request with a token of the application in the settings. */
type Sender = (
  settings: Settings,
  request: HttpClientRequest.HttpClientRequest,
) => Effect.Effect<Http.Answer, Failure.ModuleError>;

export const hmrc = Authority.make({
  settings: Settings,
  prefixes: ["GB"],
  open: Effect.fnUntraced(function* (settings) {
    // wsctl keeps what it opened while the settings stay, and so the token, which serves for hours.
    const { verifying: client } = yield* Http.Http;
    const send: Sender = yield* Http.authorized(client, grantWith(client));

    const check = (
      number: Authority.VatNumber,
      asker: Authority.VatNumber | null,
    ): Effect.Effect<Authority.Finding, Failure.ModuleError> =>
      Effect.gen(function* () {
        const path = Array.join([number.digits, ...(asker === null ? [] : [asker.digits])], "/");
        const answer = yield* send(
          settings,
          HttpClientRequest.get(`${baseOf(settings)}/organisations/vat/check-vat-number/lookup/${path}`).pipe(
            HttpClientRequest.setHeader("Accept", "application/vnd.hmrc.2.0+json"),
          ),
        );
        if (Http.isSuccess(answer)) {
          const { consultationNumber = "", target } = yield* Http.json(Found)(answer);
          const { countryCode, line1, postcode } = target.address;
          return {
            isValid: true,
            name: target.name,
            address: Array.join([line1, postcode, countryCode], "\n"),
            reference: consultationNumber,
          };
        }
        if (answer.status === 404) return Authority.notFound;
        // It does not say which of both numbers is wrong. Asked without that of the operator, it means the other one.
        if (answer.status === 400 || answer.status === 403) {
          if (asker !== null) return yield* check(number, null);
          if (answer.status === 400) return Authority.notFound;
        }
        return yield* explained(answer);
      });
    return { check, trial: Effect.asVoid(check(nobodys, null)) };
  }),
});
