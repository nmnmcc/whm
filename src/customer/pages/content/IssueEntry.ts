/** An outage or maintenance, as customers read about it. */
import type { Html } from "effect/ui/html";

import { foreign, Prose } from "#components/Prose";
import { Facts, Moment } from "#components/Show";
import { IssueBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { NetworkIssueView } from "#domain/Content";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

export const IssueEntry = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: CustomerTexts; readonly words: Wording },
  { body, endsAt, id, kind, server, startsAt, status, title }: NetworkIssueView,
) => {
  const { status: own } = texts.content;
  return (
    h.article
      .key(id)
      // Notices lead to it.
      .id(id)
      .class("card stack")
      .children(
        h.div
          .class("row-apart")
          .children(h.h3.attr("lang", foreign(words, title)).children(title.text), IssueBadge(h, words, status)),
        h.div.attr("lang", foreign(words, body)).children(Prose(h, body.text)),
        Facts(h, [
          [own.kind, words.messages.vocabulary.issueKind[kind]],
          [own.server, server],
          [own.begin, Moment(h, words, startsAt)],
          [own.end, endsAt === null ? null : Moment(h, words, endsAt)],
        ]),
      )
  );
};
