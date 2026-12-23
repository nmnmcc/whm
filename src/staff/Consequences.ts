/** What something that staff are about to do brings with it, above the button that does it. */
import { Array, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { explain, type Failure } from "#components/Failure";
import { Icon, type IconName } from "#components/Icon";
import { Day } from "#components/Show";
import type { Wording } from "#components/Words";
import { Consequence, type Consequences as Found } from "#domain/Consequences";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { serviceTitle } from "./Links.ts";

/** So many are named. More of them are only counted. */
const mostNamed = 5;

const icons: Readonly<Record<Consequence["_tag"], IconName>> = { Mails: "mail", Suspension: "suspend" };

/** What is asked for is not complete before the form is. Until then, and if there is nothing, nothing is said. */
export const Consequences = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  result: AsyncResult.AsyncResult<Found, Failure>,
) => {
  const { consequences: own } = texts.frame;
  const failure = AsyncResult.error(result);
  // Why it is refused counts more than what it was before.
  if (Option.isSome(failure)) return h.p.class("notice notice-bad").children(explain(failure.value, words));
  const found = Option.getOrElse(AsyncResult.value(result), (): Found => []);
  if (Array.isReadonlyArrayEmpty(found)) return null;
  const nameOf = Consequence.match({
    Mails: () => own.mails,
    Suspension: ({ service }) => own.suspension(serviceTitle(words, texts, service)),
  });
  const measureOf = Consequence.match({
    Mails: ({ count }) => [words.format.number(count)],
    Suspension: ({ from, to }) => [
      from !== null && h.s.children(Day(h, words, from)),
      from !== null && " → ",
      to === null ? own.never : Day(h, words, to),
    ],
  });
  return h.section
    .class("consequences")
    .children(
      h.h3(own.title),
      h.ul.children(
        ...Array.map(Array.take(found, mostNamed), (each, index) =>
          h.li
            .key(`${index}`)
            .children(
              Icon(h, icons[each._tag]),
              h.span(nameOf(each)),
              h.span.class("number").children(...measureOf(each)),
            ),
        ),
      ),
      found.length > mostNamed && h.p.class("faint").children(own.more(words.format.number(found.length - mostNamed))),
    );
};
