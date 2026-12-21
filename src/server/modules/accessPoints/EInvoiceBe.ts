/**
 * e-invoice.be, an access point to Peppol with a public API. A company there
 * has a key of its own, and sends from the Peppol IDs that e-invoice.be has
 * registered for it. That of a sandbox company sends every document by e-mail
 * to the company itself instead of through Peppol, at the same address.
 *
 * A send that is asked for again is answered with `405` once the document is
 * on its way or has arrived, and does not deliver it twice. A document that
 * could not be delivered is sent again in the same way. e-invoice.be does not
 * say why one failed.
 *
 * @see https://docs.e-invoice.be
 */
import { Array, Effect, Option, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import type { AccessPointSettings } from "#domain/Modules";

import { type AccessPointDriver, define, type Progress } from "../AccessPoint.ts";
import { type Answer, exchange, Http, isSuccess, json } from "../Http.ts";
import { type ModuleError, refused, unreachable } from "../ModuleError.ts";

type Settings = AccessPointSettings<"einvoicebe">;

const base = "https://api.e-invoice.be";

/** The names of documents there, such as `doc-4f8a2c6e…`. They become parts of addresses. */
const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,100}$/u));

const State = Schema.Literals(["DRAFT", "TRANSIT", "FAILED", "SENT", "RECEIVED"]);

const Document = Schema.Struct({ id: Name, state: State });

/** A text, or the problems of a request that does not fit, one for each field. */
const Failure = Schema.Struct({
  detail: Schema.Union([Schema.String, Schema.Array(Schema.Struct({ msg: Schema.String }))]),
});

const explained = (answer: Answer): Effect.Effect<never, ModuleError> =>
  Effect.flatMap(Effect.option(json(Failure)(answer)), (failure) => {
    const detail = Option.match(failure, {
      onNone: () => `The answer has the status ${answer.status}.`,
      onSome: ({ detail: said }) =>
        typeof said === "string"
          ? said
          : Array.join(
              Array.map(said, ({ msg }) => msg),
              " ",
            ),
    });
    if (answer.status === 401) return refused("e-invoice.be does not accept the API key.");
    return answer.status === 429 || answer.status >= 500 ? unreachable(detail) : refused(detail);
  });

/** What the states there mean. Only documents that come in are `RECEIVED`. */
const progresses: Readonly<Record<typeof State.Type, Progress>> = {
  DRAFT: { state: "waiting" },
  TRANSIT: { state: "transit" },
  FAILED: { state: "failed", detail: null },
  SENT: { state: "delivered" },
  RECEIVED: { state: "delivered" },
};

/** What a successful answer says, or the failure that another one tells. */
const understood = <S extends Schema.Constraint>(schema: S) =>
  Effect.fnUntraced(function* (answer: Answer) {
    return isSuccess(answer) ? yield* json(schema)(answer) : yield* explained(answer);
  });

export const einvoicebe: Effect.Effect<AccessPointDriver, never, Http> = Effect.gen(function* () {
  const { verifying: client } = yield* Http;

  return define("einvoicebe", ({ apiKey }: Settings) => {
    const send = (request: HttpClientRequest.HttpClientRequest) =>
      exchange(client, request.pipe(HttpClientRequest.bearerToken(apiKey), HttpClientRequest.acceptJson));

    return {
      trial: send(HttpClientRequest.get(`${base}/api/me/`)).pipe(
        Effect.flatMap((answer) => (isSuccess(answer) ? Effect.void : explained(answer))),
      ),
      upload: (ubl) =>
        send(
          HttpClientRequest.post(`${base}/api/documents/ubl`).pipe(
            HttpClientRequest.bodyFormDataRecord({
              file: new File([ubl], "document.xml", { type: "application/xml" }),
            }),
          ),
        ).pipe(
          Effect.flatMap(understood(Document)),
          Effect.map(({ id }) => id),
        ),
      // Without the IDs it would take them from the tax numbers in the document, which need not be those of Peppol.
      send: (reference, { receiver, sender }) =>
        send(
          HttpClientRequest.post(`${base}/api/documents/${reference}/send`).pipe(
            HttpClientRequest.setUrlParams({
              sender_peppol_scheme: sender.scheme,
              sender_peppol_id: sender.value,
              receiver_peppol_scheme: receiver.scheme,
              receiver_peppol_id: receiver.value,
            }),
          ),
        ).pipe(
          Effect.flatMap((answer) => (isSuccess(answer) || answer.status === 405 ? Effect.void : explained(answer))),
        ),
      progress: (reference) =>
        send(HttpClientRequest.get(`${base}/api/documents/${reference}`)).pipe(
          Effect.flatMap(understood(Document)),
          Effect.map(({ state }) => progresses[state]),
        ),
    };
  });
});
