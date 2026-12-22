/**
 * Everything that wsctl does between an order and its renewal. Each part has a card, and what is most to look at has
 * the most room.
 */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Record } from "effect";

import { Language } from "#domain/Language";
import { panels, registrars, type Words } from "#domain/Modules";
import { catalogs } from "#localization/Catalogs";
import { labelOf } from "#server/Modules";
import { bundled } from "#server/plugins/Bundled";
import { brought } from "#server/plugins/Loader";

import { Picture } from "../Pictures.ts";
import type { Markup, Shown } from "../Sheet.ts";
import type { Named } from "../Texts.ts";
import type { Section } from "./Reader.ts";

const Card = (h: Markup, place: string, icon: string, { about, name }: Named, ...shown: ReadonlyArray<Shown>) =>
  h.article
    .class(`part part-${place}`)
    .children(h.div.class("part-words").children(Icon(h, icon), h.h3(name), h.p(about)), ...shown);

/** The systems that wsctl speaks to, by the names that they have in the program. */
const Names = (h: Markup, names: ReadonlyArray<string>) =>
  h.ul.class("names").children(Array.map(names, (name) => h.li(name)));

const labels = (modules: Readonly<Record<string, { readonly label: string }>>) =>
  Array.map(Record.values(modules), ({ label }) => label);

/** What comes with wsctl. Others install more. */
const { authorities, gateways } = brought(bundled);

const translated = (modules: ReadonlyArray<{ readonly label: Words; readonly name: string }>, language: Language) =>
  Array.map(modules, ({ label, name }) => labelOf(label, name, language));

/** What stands on an invoice when the customer owes the tax, as it does there in each language. */
const Law = (h: Markup) =>
  h.ul
    .class("law")
    .children(
      Array.map(Language.literals, (language) =>
        h.li.attr("lang", language).children(catalogs[language].document.reverseCharge),
      ),
    );

export const Parts: Section = (h, to, { language, words: { parts } }) =>
  h.section
    .class("calm")
    .children(
      h.h2.class("poster").children(parts.title),
      h.div
        .class("parts")
        .children(
          Card(
            h,
            "store",
            "storefront",
            parts.store,
            Picture(h, to, { language, place: "store", sizes: "(width < 600px) 36rem, (width < 1000px) 90vw, 52rem" }),
          ),
          Card(
            h,
            "billing",
            "receipt_long",
            parts.billing,
            Picture(h, to, { language, place: "invoice", sizes: "20rem" }),
          ),
          Card(h, "taxes", "account_balance", parts.taxes, Names(h, translated(authorities, language)), Law(h)),
          Card(h, "servers", "dns", parts.servers, Names(h, labels(panels))),
          Card(h, "domains", "globe", parts.domains, Names(h, labels(registrars))),
          Card(h, "payments", "credit_card", parts.payments, Names(h, translated(gateways, language))),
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
