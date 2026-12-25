/** Finds out when somebody was last there, as pages also ask while nobody is. Only that counts as a use of a session. */
import { Array, Duration, Effect } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";

import { idleHeader } from "#domain/api/Access";

import { Idle } from "../Sessions.ts";

/** What browsers load when somebody opens it, or a script asks for. All else belongs to a page, such as its pictures. */
const opened = ["document", "iframe", "empty"];

const idle = Effect.map(HttpServerRequest.HttpServerRequest, ({ headers }) => {
  const { [idleHeader]: told, "sec-fetch-dest": use } = headers;
  if (told === undefined) return use === undefined || Array.contains(opened, use) ? Duration.zero : Duration.infinity;
  return /^\d+$/u.test(told) ? Duration.seconds(Number(told)) : Duration.infinity;
});

export const layer = HttpRouter.middleware((httpEffect) => Effect.provideServiceEffect(httpEffect, Idle, idle)).layer;
