/** What someone reads who finds the pages for customers closed: from when to when, and what the operator says of it. */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { SiteClosedNotice } from "#domain/SiteClosings";

import { foreign, Prose } from "./Prose.ts";
import { Facts } from "./Show.ts";
import type { Wording } from "./Words.ts";

export const SiteClosed = <M, Title extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  title: Title,
  { email, endsAt, startsAt, text }: SiteClosedNotice,
) => {
  const { siteClosing: closing } = words.messages;
  return h.section.class("stack stack-l").children(
    title,
    (startsAt !== null || endsAt !== null) &&
      Facts(h, [
        [closing.start, startsAt === null ? null : words.format.instant(startsAt)],
        [closing.end, endsAt === null ? null : words.format.instant(endsAt)],
      ]),
    text !== null && h.div.attr("lang", foreign(words, text)).children(Prose(h, text.text)),
    email !== null && h.p(h.a.attr("href", `mailto:${email}`).children(email)),
  );
};
