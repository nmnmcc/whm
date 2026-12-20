/** Everything that whm does between an order and its renewal. Each part has a card, and what is most to look at has the most room. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Record } from "effect";

import { gateways, panels, registrars } from "#domain/Modules";

import { Picture } from "../Pictures.ts";
import type { Markup, Shown } from "../Sheet.ts";
import type { Named } from "../Texts.ts";
import type { Section } from "./Reader.ts";

const Card = (h: Markup, place: string, icon: string, { about, name }: Named, shown?: Shown) =>
  h.article
    .class(`part part-${place}`)
    .children(h.div.class("part-words").children(Icon(h, icon), h.h3(name), h.p(about)), shown);

/** The systems that whm speaks to, by the names that they have in the program. */
const Names = (h: Markup, names: ReadonlyArray<string>) =>
  h.ul.class("names").children(Array.map(names, (name) => h.li(name)));

const labels = (modules: Readonly<Record<string, { readonly label: string }>>) =>
  Array.map(Record.values(modules), ({ label }) => label);

export const Parts: Section = (h, to, { language, words: { parts } }) =>
  h.section.class("calm").children(
    h.h2.class("poster").children(parts.title),
    h.div.class("parts").children(
      Card(
        h,
        "store",
        "storefront",
        parts.store,
        Picture(h, to, { language, place: "store", sizes: "(width < 600px) 36rem, (width < 1000px) 90vw, 52rem" }),
      ),
      Card(h, "billing", "receipt_long", parts.billing, Picture(h, to, { language, place: "invoice", sizes: "20rem" })),
      Card(h, "servers", "dns", parts.servers, Names(h, labels(panels))),
      Card(h, "domains", "globe", parts.domains, Names(h, labels(registrars))),
      Card(
        h,
        "payments",
        "credit_card",
        parts.payments,
        Names(
          h,
          Array.map(labels(gateways), (label) => label || parts.payments.transfer),
        ),
      ),
      Card(h, "staff", "badge", parts.staff, Picture(h, to, { language, place: "report", sizes: "20rem" })),
      Card(
        h,
        "support",
        "forum",
        parts.support,
        Picture(h, to, { language, place: "ticket", sizes: "(width < 600px) 36rem, (width < 1000px) 90vw, 52rem" }),
      ),
    ),
  );
