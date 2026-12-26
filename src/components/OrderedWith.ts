/** What is ordered with a quote beside what its lines say, so that nobody accepts what they could not read. */
import { Array, String } from "effect";
import type { Html } from "effect/ui/html";

import type { Printed } from "#domain/CustomFields";
import type { QuoteView } from "#domain/Quotes";
import { nameOf } from "#domain/Registrant";
import { shownText } from "#localization/Shown";

import { PartyLines } from "./PartyLines.ts";
import { Part } from "./Record.ts";
import { Facts } from "./Show.ts";
import type { Wording } from "./Words.ts";

/** What was filled in for one thing: by what name, and what stands there, line by line. */
type Filled = readonly [label: string, lines: ReadonlyArray<string>];

export const OrderedWith = <M>(h: Html.H<M>, words: Wording, { buyer, order }: Pick<QuoteView, "buyer" | "order">) => {
  if (order === null) return null;
  const { domains, notes, postal, products, referrer, registrant } = order;
  const { format, messages, translate } = words;
  const { document, machine, registry } = messages;
  const { ordered: own } = document;

  const answered = (answers: ReadonlyArray<Printed>): ReadonlyArray<Filled> =>
    Array.map(answers, (answer) => [
      translate(answer.name),
      Array.fromIterable(String.linesIterator(shownText(words, answer.value))),
    ]);
  const things = Array.filter(
    [
      ...Array.map(products, ({ answers, domain, name, sshKey }) => ({
        name: translate(name),
        about: domain === null ? "" : format.host(domain),
        filled: [
          [machine.sshKey, sshKey === null ? [] : [sshKey]],
          ...answered(answers),
        ] satisfies ReadonlyArray<Filled>,
      })),
      ...Array.map(domains, ({ answers, hasTransferCode, language, name, nameservers }) => ({
        name: format.host(name),
        about: "",
        filled: [
          [registry.whois.nameservers, Array.map(nameservers, format.host)],
          [registry.nameLanguage, language === null ? [] : [format.language(language)]],
          [own.transferCode, hasTransferCode === null ? [] : [hasTransferCode ? own.given : own.missing]],
          ...answered(answers),
        ] satisfies ReadonlyArray<Filled>,
      })),
    ],
    ({ filled }) => Array.some(filled, ([, lines]) => Array.isReadonlyArrayNonEmpty(lines)),
  );
  const isRegistered = Array.isReadonlyArrayNonEmpty(domains);
  if (!isRegistered && Array.isReadonlyArrayEmpty(things) && notes === "" && referrer === null) return null;

  /** Domains are for whoever has the account, unless somebody else was named. */
  const forWhom =
    registrant === null
      ? PartyLines(h, words, { ...buyer, taxId: "" })
      : h.div(
          PartyLines(h, words, {
            name: nameOf(registrant),
            company: registrant.organization,
            address: postal,
            country: registrant.address.country,
            taxId: "",
          }),
          h.div(registrant.email),
          h.div(format.phone(registrant.phone)),
        );

  return Part(
    h,
    { title: own.title },
    Facts(h, [
      [registry.whois.registrant, isRegistered ? forWhom : null],
      [own.notes, notes === "" ? null : h.div.class("written").children(notes)],
      [own.referrer, referrer],
    ]),
    // Two products may be alike, so that only their place tells them apart.
    ...Array.map(things, ({ about, filled, name }, place) =>
      h.div
        .key(`${place}`)
        .class("stack")
        .children(
          h.div(h.h3(name), String.isNonEmpty(about) && h.div.class("faint small").children(about)),
          Facts(
            h,
            Array.map(filled, ([label, lines]) => [
              label,
              Array.isReadonlyArrayEmpty(lines)
                ? null
                : h.div(...Array.map(lines, (line, index) => h.div.key(`${index}`).children(line))),
            ]),
          ),
        ),
    ),
  );
};
