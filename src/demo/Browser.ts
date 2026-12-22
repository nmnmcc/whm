/** A browser without a window: it calls the API as the scripts of the pages do, and keeps the cookies that it gets. */
import { Effect, flow, Redacted, Ref, Schema } from "effect";
import { Digest } from "effect/crypto";
import { Cookies, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { confirming } from "#components/Confirming";
import { proving, type Solver, work } from "#components/Proving";
import type { Realm } from "#domain/Access";
import { CustomerSide } from "#domain/api/CustomerSide";
import { SharedSide } from "#domain/api/SharedSide";
import { StaffSide } from "#domain/api/StaffSide";
import { Confirmation, SignIn } from "#domain/Credentials";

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

/** Everyone in the sample and in the demo has the same password. */
export const password = "correct horse battery staple";

/**
 * Opens a browser for the installation at an address. It solves the puzzles
 * of wsctl, and has no widgets of others. Whoever has to show again that it
 * is them types their password.
 */
export const open = Effect.fnUntraced(function* (baseUrl: string, jar?: Ref.Ref<Cookies.Cookies>) {
  const solve = work(yield* Digest.Digest);
  const solver: Solver = (puzzle) => (puzzle._tag === "Work" ? Effect.asSome(solve(puzzle)) : Effect.succeedNone);
  const transformClient = flow(proving(solver), keepingIn(jar ?? (yield* Ref.make(Cookies.empty))));
  const shared = yield* HttpApiClient.make(SharedSide, { baseUrl, transformClient });
  const showing = (realm: Realm) =>
    given(Confirmation, { password: Redacted.make(password) }).pipe(
      Effect.flatMap((payload) => shared.entrance.confirm({ params: { realm }, payload })),
      Effect.match({ onFailure: () => false, onSuccess: ({ _tag }) => _tag === "Confirmed" }),
    );
  const asking = (realm: Realm) => ({ baseUrl, transformClient: flow(confirming(showing(realm)), transformClient) });
  return {
    shared,
    customer: yield* HttpApiClient.make(CustomerSide, asking("customer")),
    staff: yield* HttpApiClient.make(StaffSide, asking("staff")),
  };
});
export type Browser = Effect.Success<ReturnType<typeof open>>;

export const signIn = Effect.fnUntraced(function* ({ shared }: Browser, realm: Realm, email: string) {
  const payload = yield* given(SignIn, { email, password: Redacted.make(password), code: null });
  yield* shared.entrance.signIn({ params: { realm }, payload });
});
