/** What the pages have in common on which a running service gets another plan, another term or other options. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Refused } from "#domain/Errors";

import { explain, type Failure } from "./Failure.ts";
import { Loaded } from "./Loaded.ts";
import type { Wording } from "./Words.ts";

const isRefused = Schema.is(Refused);

/** What is on offer for a service. The rules may forbid it for a while, which is a note and no failure. */
export const Offered = <M, A, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A) => C,
) =>
  Option.match(Option.filter(AsyncResult.error(result), isRefused), {
    onNone: () => Loaded(h, words, result, view),
    onSome: (refused) => h.p.class("faint").children(explain(refused, words)),
  });
