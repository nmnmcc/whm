/**
 * VAT numbers that Acme knows. The API that this speaks to is made up: change
 * it to that of the authority, and the answers in the test as well.
 */
import { Authority, Failure, Http, Plugin, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import { name, texts } from "./texts.ts";

const base = "https://api.acme.example/v1";

const Company = Schema.Struct({ name: Schema.String, address: Schema.String });

export const authority = Authority.make({
  settings: Schema.Struct({ apiKey: Setting.Secret }),
  // Those that begin with GB. wsctl asks nothing about any other.
  prefixes: ["GB"],
  open: Effect.fnUntraced(function* ({ apiKey }) {
    const { verifying: client } = yield* Http.Http;
    return {
      check: Effect.fnUntraced(function* ({ digits }: Authority.VatNumber) {
        const answer = yield* Http.exchange(
          client,
          HttpClientRequest.get(`${base}/numbers/${digits}`).pipe(HttpClientRequest.bearerToken(apiKey)),
        );
        if (answer.status === 404) return Authority.notFound;
        // It may be away for a while. That says nothing about the number, so wsctl asks again later.
        if (!Http.isSuccess(answer)) return yield* Failure.unreachable(answer.text);
        return { isValid: true, reference: "", ...(yield* Http.json(Company)(answer)) };
      }),
    };
  }),
});

export default Plugin.make({ name, texts, provides: { authorities: { [name]: authority } } });
