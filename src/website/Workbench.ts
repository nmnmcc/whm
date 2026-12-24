/** The picture of the workbench on the first page. Its menu has the names of the real one, and what is on it is made up. */
import { Array } from "effect";

import { Sign } from "#components/Sign";
import { Amount } from "#domain/Amount";
import type { Language } from "#domain/Language";
import { CurrencyCode } from "#domain/Text";
import { texts as de } from "#localization/catalogs/de/staff/index";
import { texts as en } from "#localization/catalogs/en/staff/index";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { texts as fr } from "#localization/catalogs/fr/staff/index";
import { texts as ja } from "#localization/catalogs/ja/staff/index";
import { texts as ptBR } from "#localization/catalogs/pt-BR/staff/index";
import { texts as zhHans } from "#localization/catalogs/zh-Hans/staff/index";
import { texts as zhHant } from "#localization/catalogs/zh-Hant/staff/index";
import type { Format } from "#localization/Format";
import { areas } from "#staff/Navigation";

import type { Markup, Shown } from "./Sheet.ts";
import { type Texts, texts } from "./Texts.ts";

const staff: Readonly<Record<Language, StaffTexts>> = {
  en,
  "zh-Hans": zhHans,
  "zh-Hant": zhHant,
  ja,
  de,
  fr,
  "pt-BR": ptBR,
};

interface Task {
  readonly type: keyof Texts["workbench"];
  readonly subject: string;
  readonly customer: string;
  readonly status: keyof Texts["workbench"];
  readonly at: string;
}

const tasks: ReadonlyArray<Task> = [
  { type: "ticket", subject: "3187", customer: "Lena Schmidt", status: "unanswered", at: "09:30" },
  { type: "ticket", subject: "3186", customer: "Nils Berg", status: "unanswered", at: "10:15" },
  { type: "service", subject: "yamada-shop.example", customer: "山田花子", status: "failed", at: "11:02" },
  { type: "order", subject: "10422", customer: "João Souza", status: "paid", at: "12:00" },
  { type: "order", subject: "10421", customer: "Amélie Laurent", status: "paid", at: "12:00" },
  { type: "invoice", subject: "98114", customer: "Studio Marchetti", status: "overdue", at: "17:00" },
  {
    type: "cancellation",
    subject: "jonas-schmidt.example",
    customer: "Jonas Schmidt",
    status: "requested",
    at: "18:00",
  },
];

/** How high each month is, in percent of the last one. */
const months = [31, 34, 38, 41, 47, 52, 58, 64, 73, 81, 90, 100];

const income = { amount: Amount.make(14_880), currency: { code: CurrencyCode.make("EUR"), decimals: 0 } };

/** Nobody can use it, so it is one picture for whoever hears the page. */
export const Workbench = (h: Markup, language: Language, format: Format): Shown => {
  const words = texts[language].workbench;
  const { frame, titles } = staff[language];
  const { areas: names } = frame;
  const waiting = format.number(tasks.length);
  return h.div
    .class("workbench")
    .attrs({ role: "img", "aria-label": names.overview })
    .children(
      h.div
        .class("menu")
        .children(
          Sign(h),
          h.ul.children(
            ...Array.map(areas, (area) =>
              area === "overview" ? h.li.class("here").children(names[area], h.b(waiting)) : h.li(names[area]),
            ),
          ),
        ),
      h.div
        .class("desk")
        .children(
          h.div
            .class("figures")
            .children(
              h.div
                .class("growth")
                .children(
                  h.p(words.income),
                  h.strong(format.money(income)),
                  h.div
                    .class("months")
                    .children(...Array.map(months, (height) => h.i.style({ blockSize: `${height}%` }))),
                ),
              h.div.children(h.p(words.customers), h.strong(format.number(1240))),
              h.div.children(h.p(words.services), h.strong(format.number(2310))),
              h.div.class("due").children(h.p(titles.Queue), h.strong(waiting)),
            ),
          h.table.children(
            h.thead(
              h.tr.children(
                h.th(words.type),
                h.th(words.subject),
                h.th.class("whose").children(words.customer),
                h.th(words.status),
                h.td.class("at"),
              ),
            ),
            h.tbody(
              ...Array.map(tasks, ({ at, customer, status, subject, type }) =>
                h.tr.children(
                  h.td(words[type]),
                  h.td(h.u(subject)),
                  h.td.class("whose").children(customer),
                  h.td.class(status === "failed" || status === "overdue" ? "wrong" : "").children(words[status]),
                  h.td.class("at").children(at),
                ),
              ),
            ),
          ),
        ),
    );
};
