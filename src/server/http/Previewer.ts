/** Whether whoever asks may see how pages will be: staff who may see the settings, from where staff can be. */
import { Effect, Option } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { staffCookie } from "#domain/api/Access";
import { grants } from "#domain/Permission";

import * as Sessions from "../Sessions.ts";
import { address } from "./Whence.ts";

export const mayPreview = Effect.gen(function* () {
  const token = yield* HttpApiBuilder.securityDecode(staffCookie);
  return Option.exists(
    yield* Sessions.staffOf(token, yield* address),
    ({ needsSecondStep, permissions }) => !needsSecondStep && grants(permissions, "settings"),
  );
});
