/**
 * What is around every call, on both sides. The types have names, as the
 * whole contract is too long for the declarations of the client otherwise.
 */
import type { HttpApi, HttpApiGroup } from "effect/http-api";

import { SameOrigin } from "./Access.ts";
import { Protocol } from "./Protocol.ts";

/** The groups of a side. */
export type GroupsOf<Side> = Side extends HttpApi.HttpApi<infer _Id, infer Groups> ? Groups : never;

/** A side with what is around it. */
export type Inside<Id extends string, Groups> = HttpApi.HttpApi<
  Id,
  HttpApiGroup.AddPrefix<HttpApiGroup.AddMiddleware<HttpApiGroup.AddMiddleware<Groups, SameOrigin>, Protocol>, "/api">
>;

export const inside = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  side: HttpApi.HttpApi<Id, Groups>,
): Inside<Id, Groups> => side.middleware(SameOrigin).middleware(Protocol).prefix("/api");
