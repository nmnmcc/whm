/** A browser without a window: it calls the API as the scripts of the pages do, and keeps the cookies that it gets. */
import { Effect, flow, Redacted, Ref, Schema } from "effect";
import { Cookies, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { CustomerSide } from "#domain/api/CustomerSide";
import { SharedSide } from "#domain/api/SharedSide";
import { StaffSide } from "#domain/api/StaffSide";
import { SignIn } from "#domain/Credentials";

/** What a person types, as the API takes it. */
export const given = <A, I>(schema: Schema.Codec<A, I>, value: I) => Effect.orDie(Schema.decodeEffect(schema)(value));

/**
 * Has a client keep its cookies in a jar. Like any browser it takes a
 * machine's own address for a safe one, which the client of Effect does not,
 * so that it would not keep the cookies of a session.
 */
export const keepingIn = (jar: Ref.Ref<Cookies.Cookies>) =>
  flow(
    HttpClient.mapRequestEffect((request: HttpClientRequest.HttpClientRequest) =>
      Effect.map(Ref.get(jar), (cookies) =>
        HttpClientRequest.setHeaders(request, {
          cookie: Cookies.toCookieHeader(cookies),
          "sec-fetch-site": "same-origin",
        }),
      ),
    ),
    HttpClient.tap(({ cookies }) => Ref.update(jar, Cookies.merge(cookies))),
  );

/** Opens a browser for the installation at an address. */
export const open = Effect.fnUntraced(function* (baseUrl: string, jar?: Ref.Ref<Cookies.Cookies>) {
  const options = { baseUrl, transformClient: keepingIn(jar ?? (yield* Ref.make(Cookies.empty))) };
  return {
    shared: yield* HttpApiClient.make(SharedSide, options),
    customer: yield* HttpApiClient.make(CustomerSide, options),
    staff: yield* HttpApiClient.make(StaffSide, options),
  };
});
export type Browser = Effect.Success<ReturnType<typeof open>>;

/** Everyone in the sample and in the demo has the same password. */
export const password = "correct horse battery staple";

export const signIn = Effect.fnUntraced(function* ({ shared }: Browser, realm: "customer" | "staff", email: string) {
  const payload = yield* given(SignIn, { email, password: Redacted.make(password), code: null });
  yield* shared.entrance.signIn({ params: { realm }, payload });
});
