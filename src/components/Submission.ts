/** How far something is that was sent to the server. */
import { Button, LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { show } from "@nmnmcc/material/Snackbar";
import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { wayBack } from "./Doubt.ts";
import { explain, Failure } from "./Failure.ts";
import type { Wording } from "./Words.ts";

export const Submission = Schema.TaggedUnion({
  Idle: {},
  Pending: {},
  Failed: { failure: Failure },
  Done: {},
});
export type Submission = typeof Submission.Type;

export const idle: Submission = { _tag: "Idle" };
export const pending: Submission = { _tag: "Pending" };
export const done: Submission = { _tag: "Done" };
export const failed = (failure: Failure): Submission => ({ _tag: "Failed", failure });

/** What went wrong, where it was asked for. It stays there until it is tried again. */
export const Wrong = <M>(h: Html.H<M>, text: string) =>
  h.p
    .class("notice notice-bad")
    .attr("role", "alert")
    .children(Icon(h, "error", { filled: true }), h.span(text));

/** What is told for a moment at the edge of the window, so that nothing on the page moves. The same text takes the place of itself. */
export const told = (text: string) => show({ id: text, message: text });

/** Says what went wrong, if something did. */
export const Outcome = <M>(h: Html.H<M>, words: Wording, submission: Submission) =>
  submission._tag === "Failed" ? Wrong(h, explain(submission.failure, words)) : null;

/** What a button says of itself while what it asked for is on its way. It keeps the focus meanwhile. */
export const busy = (submission: Submission) => (submission._tag === "Pending" ? "true" : undefined);

/** The button that sends a form. It stands out less where the way on is another one. */
export const Submit = <M>(
  h: Html.H<M>,
  label: string,
  submission: Submission,
  color: "filled" | "tonal" | "outlined" = "filled",
) =>
  Button(h, { label, color, type: "submit", disabled: submission._tag === "Pending", softDisabled: true }).attr(
    "aria-busy",
    busy(submission),
  );

/** The end of what stands in front of a page: the way back, and the way on if there is one, with what that says. */
export const Finish = <M, C extends View.Content<M, any> | null>(
  h: Html.H<M>,
  { messages: { common } }: Pick<Wording, "messages">,
  back: string,
  on: C,
  says = "",
) =>
  h.div
    .class("finish")
    .children(
      LinkButton(h, { label: on === null ? common.close : wayBack(common, says), href: back, color: "text" }),
      on,
    );
