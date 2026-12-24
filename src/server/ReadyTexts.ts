/** What staff can put into an answer without writing it: canned replies, and links to articles of the help. */
import { Array, Effect, Order, pipe, Predicate, String } from "effect";

import { CustomerRoute } from "#customer/routes";
import type { TicketId } from "#domain/Ids";
import { beginningOf, escaped } from "#domain/Markdown";
import { partsOf } from "#domain/Placeholders";
import { addressIn } from "#domain/Site";
import type { ReadyFilter, ReadyTexts } from "#domain/Support";
import { find as findText } from "#domain/Translated";

import * as Content from "./Content.ts";
import { Database } from "./database/Database.ts";
import { folded, wordsOf } from "./database/Words.ts";
import { known, Office } from "./Operation.ts";
import { Site } from "./Site.ts";
import { cannedReplyList, colleague, sighted, speaking } from "./Support.ts";

/** How much of an article staff see before they send a link to it. */
const glimpse = 600;

/** What can go into an answer in a ticket. Those come first of which the name has every word that is looked for. */
export const find = Effect.fn("ReadyTexts.find")(function* (ticketId: TicketId, { search = "" }: ReadyFilter) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { url } = yield* Site;
  const who = yield* colleague;
  const id = yield* sighted(who, ticketId);
  const { customerId, language } = yield* known(
    read.query.tickets.findFirst({ where: { id }, columns: { customerId: true, language: true } }),
  );
  const { facts } = yield* speaking(id, who.adminId);
  const words = wordsOf(search);
  const fits = (text: string) => Array.every(words, (word) => String.includes(word)(folded(text)));
  const replies = pipe(
    yield* cannedReplyList,
    Array.flatMap(({ category, id: reply, message, name }) =>
      Array.map(Array.fromNullishOr(findText(message, [language, settings.language])), (written) => ({
        id: reply,
        category,
        name,
        ...written,
      })),
    ),
    Array.filter(({ category, name, text }) => fits(`${name} ${category} ${text}`)),
    Array.sortWith(({ name }) => fits(name), Order.flip(Order.Boolean)),
    Array.map(({ text, ...reply }) => ({ ...reply, parts: partsOf(text, facts) })),
  );
  const articles = yield* Content.offered(search, {
    language,
    customer: Predicate.isNull(customerId) ? null : { id: customerId, seesServices: false },
  });
  return {
    replies,
    articles: Array.map(articles, ({ body, category, id: article, title }) => ({
      id: article,
      title,
      category,
      beginning: beginningOf(body.text, glimpse),
      link: `[${escaped(title.text)}](${addressIn({ url: url.href }, CustomerRoute.Article.href({ params: { id: article } }))})`,
    })),
  } satisfies ReadyTexts;
});
