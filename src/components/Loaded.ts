/** What was asked for, or why it is not there. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { NotFound } from "#domain/Errors";

import { explain, type Failure } from "./Failure.ts";
import { Page } from "./Page.ts";
import type { Wording } from "./Words.ts";

const isMissing = Schema.is(NotFound);

/** Within a page, such as a list beside others. */
export const Loaded = <M, A, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A) => C,
) =>
  AsyncResult.match(result, {
    onInitial: () => h.p.class("loading").attr("role", "status").children(words.messages.common.loading),
    onFailure: (failure) =>
      h.p
        .class("notice notice-bad")
        .attr("role", "alert")
        .children(
          Option.match(AsyncResult.error(failure), {
            onNone: () => words.messages.common.failure.broken,
            onSome: (error) => explain(error, words),
          }),
        ),
    onSuccess: ({ value }) => view(value),
  });

/** A page of its own. One that does not exist says so, and so does its title. */
export const LoadedPage = <M, A, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A) => C,
) => {
  const { common } = words.messages;
  return AsyncResult.match(result, {
    onInitial: () =>
      Page(h, {
        props: { title: common.loading, isPrivate: true },
        view: () => h.p.class("loading").attr("role", "status").children(common.loading),
      }),
    onFailure: (failure) => {
      const error = AsyncResult.error(failure);
      const { text, title } = Option.exists(error, isMissing)
        ? common.missingPage
        : {
            title: common.failure.title,
            text: Option.match(error, {
              onNone: () => common.failure.broken,
              onSome: (known) => explain(known, words),
            }),
          };
      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) => h.section.class("stack").children(page.title(h.h1), h.p(text)),
      });
    },
    onSuccess: ({ value }) => view(value),
  });
};
