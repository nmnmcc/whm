/** The messages of a ticket, as both sides read them, in the order that they come in. What is long past is folded up. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { AttachmentId } from "#domain/Ids";
import { isLatestFirst, type ReplyView } from "#domain/Support";

import { Prose, Unlinked } from "./Prose.ts";
import { Moment } from "./Show.ts";
import { Unfold } from "./Unfold.ts";
import type { Wording } from "./Words.ts";

/** So many of the last messages are shown at first. */
const recent = 5;

/** Whether a file is a picture that every browser shows. */
const isPicture = (name: string): boolean => /\.(?:png|jpe?g|gif|webp)$/i.test(name);

export interface Voice {
  readonly name: string;
  /** What someone is in the conversation. */
  readonly role: string | null;
  /** Whether it is the reader's own side that says it, the other one, or a note that the other one never sees. */
  readonly side: "note" | "other" | "own";
}

export const Conversation = <
  M,
  A extends ReplyView,
  C extends View.Children<M>[number],
  D extends View.Children<M>[number],
>(
  h: Html.H<M>,
  words: Wording,
  replies: ReadonlyArray<A>,
  {
    actions,
    below,
    href,
    voice,
  }: {
    readonly voice: (reply: A) => Voice;
    /** Where a file can be had. */
    readonly href: (file: AttachmentId) => string;
    /** What can be done with a message, or nothing. */
    readonly actions: (reply: A) => D;
    /** What stands under a message, such as the question how good it was. */
    readonly below: (reply: A) => C;
  },
) => {
  const { format, messages } = words;
  const own = messages.common.conversation;

  const entry = (reply: A) => {
    const { name, role, side } = voice(reply);
    return h.li
      .key(reply.id)
      .class(`message message-${side}`)
      .children(
        h.div
          .class("row-apart")
          .children(
            h.div
              .class("row")
              .children(
                h.strong(name),
                role !== null && h.span.class(side === "note" ? "badge badge-warn" : "faint small").children(role),
              ),
            h.div
              .class("message-end")
              .children(h.span.class("faint small").children(Moment(h, words, reply.createdAt)), actions(reply)),
          ),
        reply.notation === "plain"
          ? h.p.class("written").children(reply.message)
          : reply.author === "staff"
            ? Prose(h, reply.message)
            : Unlinked(h, reply.message),
        Array.isReadonlyArrayNonEmpty(reply.attachments) &&
          h.ul.class("files").children(
            ...Array.map(reply.attachments, ({ id, name: file, size }) =>
              h.li.key(id).children(
                h.a
                  // It is kept and not opened, so that whoever is writing does not seem to leave the page.
                  .attrs({ href: href(id), rel: "external", download: file })
                  .children(
                    isPicture(file) && h.img.attrs({ src: href(id), alt: "", height: "120", loading: "lazy" }),
                    file,
                  ),
                h.span.class("faint small").children(format.fileSize(size)),
              ),
            ),
          ),
        below(reply),
      );
  };

  const isReversed = isLatestFirst(replies);
  const latest = isReversed ? Array.take(replies, recent) : Array.takeRight(replies, recent);
  const earlier = isReversed ? Array.drop(replies, recent) : Array.dropRight(replies, recent);
  const inView = h.div
    .attrs({ role: "log", "aria-label": own.label })
    .children(h.ol.class("conversation").children(...Array.map(latest, entry)));
  return h.div
    .class("stack")
    .children(
      isReversed && inView,
      Array.isReadonlyArrayNonEmpty(earlier) &&
        Unfold(
          h,
          own.earlier(format.number(earlier.length)),
          h.ol.class("conversation").children(...Array.map(earlier, entry)),
        ),
      !isReversed && inView,
    );
};
