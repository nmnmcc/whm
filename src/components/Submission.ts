/** How far something is that was sent to the server. */
import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { explain, Failure } from "./Failure.ts";
import type { Wording } from "./Words.ts";

export const Submission = Schema.TaggedUnion({
  Idle: {},
  Pending: {},
  Failed: { failure: Failure },
  /** It was done, and the page is still there to say so. */
  Done: {},
});
export type Submission = typeof Submission.Type;

export const idle: Submission = { _tag: "Idle" };
export const pending: Submission = { _tag: "Pending" };
export const done: Submission = { _tag: "Done" };
export const failed = (failure: Failure): Submission => ({ _tag: "Failed", failure });

/**
 * Says what came of it, unless the page says that itself (`success` is null). The place for it is always there, so
 * that screen readers notice when it is filled.
 */
export const Outcome = <M>(h: Html.H<M>, words: Wording, submission: Submission, success?: string | null) =>
  h.div
    .class("outcome")
    .attr("role", "status")
    .children(
      Submission.match(submission, {
        Idle: () => null,
        Pending: () => null,
        Failed: ({ failure }) => h.p.class("notice notice-bad").children(explain(failure, words)),
        Done: () =>
          success === null ? null : h.p.class("notice notice-good").children(success ?? words.messages.common.saved),
      }),
    );

/** The button that sends a form. It stays where the focus is while the form is on its way. */
export const Submit = <M>(h: Html.H<M>, label: string, submission: Submission) =>
  h.button
    .class("button button-primary")
    .attrs({
      type: "submit",
      "aria-disabled": submission._tag === "Pending" ? "true" : undefined,
      "aria-busy": submission._tag === "Pending" ? "true" : undefined,
    })
    .children(label);
