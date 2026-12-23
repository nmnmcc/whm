/** What somebody has written with the marks of Markdown, as a part of a mail. */
import { Cause, Data, Effect, Schema, String } from "effect";
import { Html, HtmlServer } from "effect/ui/html";

import { Prose, Unlinked } from "#components/Prose";
import { withAddresses } from "#domain/Pictures";
import type { Notation, ReplyAuthor } from "#domain/Vocabulary";

import { pictureAddresses } from "../Site.ts";

/** A text as it was written, and as HTML that shows what its marks mean. */
export class Passage extends Data.Class<{ readonly text: string; readonly html: string }> {}

/** A text with the marks of Markdown for where no page is around it, so that a picture is a link there. */
export const drawn = Effect.fn("Passage.drawn")(function* (written: string, { isOwn }: { readonly isOwn: boolean }) {
  const text = withAddresses(written, yield* pictureAddresses);
  const Drawn = Html.component({ name: "Passage", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => (isOwn ? Prose(h, text) : Unlinked(h, text)),
  });
  const { failures, html } = yield* HtmlServer.renderToHtml(Drawn, {}, { static: true });
  yield* Effect.forEach(failures, ({ cause }) => Effect.die(Cause.squash(cause)), { discard: true });
  // These comments mark for a page with a script where a part begins and ends. What a marker names has no `-`, `<` or
  // `>`, and what somebody wrote is escaped, so nothing else is taken away.
  return new Passage({ text, html: String.replaceAll(/<!--[[\]][^<>-]*-->/g, "")(html) });
});

interface Written {
  readonly author: ReplyAuthor;
  readonly message: string;
  readonly notation: Notation;
}

/** A message as its page shows it. In what was written in a mail the marks mean nothing. */
export const passageOf = Effect.fnUntraced(function* ({ author, message, notation }: Written) {
  return notation === "plain" ? message : yield* drawn(message, { isOwn: author === "staff" });
});
