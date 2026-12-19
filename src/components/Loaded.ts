/** What was asked for, or why it is not there. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Forbidden, NotFound } from "#domain/Errors";

import { explain, type Failure } from "./Failure.ts";
import { Page } from "./Page.ts";
import type { Wording } from "./Words.ts";

const isMissing = Schema.is(NotFound);
const isGone = Schema.is(Schema.Union([NotFound, Forbidden]));

/**
 * What was there before still shows when asking for it again fails, so that
 * nobody loses what they are writing beside it.
 */
const remaining = <A>(failure: AsyncResult.Failure<A, Failure>): Option.Option<A> =>
  Option.exists(AsyncResult.error(failure), isGone) ? Option.none() : AsyncResult.value(failure);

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
      Option.match(remaining(failure), {
        onNone: () =>
          h.p
            .class("notice notice-bad")
            .attr("role", "alert")
            .children(
              Option.match(AsyncResult.error(failure), {
                onNone: () => words.messages.common.failure.broken,
                onSome: (error) => explain(error, words),
              }),
            ),
        onSome: view,
      }),
    onSuccess: ({ value }) => view(value),
  });

/** What stands in for a page while the browser loads its script, and if it does not get it. */
export const arriving =
  <M>(h: Html.H<M>, { messages: { common } }: Wording, address: string) =>
  ({ _tag }: Component.Lazy.Result) =>
    Page(h, {
      props: { title: _tag === "Failure" ? common.failure.title : common.loading, isPrivate: true },
      view: (page) =>
        _tag === "Failure"
          ? h.section
              .class("stack")
              .children(
                page.title(h.h1),
                h.p(common.failure.broken),
                h.p(h.a.attrs({ href: address, rel: "external" }).children(common.retry)),
              )
          : h.p.class("loading").attr("role", "status").children(common.loading),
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
      const before = remaining(failure);
      if (Option.isSome(before)) return view(before.value);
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
