/** What the first page says, in every language. The manual speaks English only. */
import type { Language } from "#domain/Language";

import { texts as de } from "./catalogs/de.ts";
import { texts as en } from "./catalogs/en.ts";
import { texts as fr } from "./catalogs/fr.ts";
import { texts as ja } from "./catalogs/ja.ts";
import { texts as ptBR } from "./catalogs/pt-BR.ts";
import { texts as zhHans } from "./catalogs/zh-Hans.ts";
import { texts as zhHant } from "./catalogs/zh-Hant.ts";

/** A text in parts, between which a line may end and within which it does not have to. */
type Parts = ReadonlyArray<string>;

/** The answer to one doubt of a provider: a heading by its lines, and what there is to say about it. */
interface Answer {
  readonly heading: ReadonlyArray<string | Parts>;
  readonly about: string;
}

/** What somebody tries with an invoice who did not pay it. A test tries each of them. */
export type Attempt = "free" | "marked" | "twice" | "refund";

/** What wsctl speaks to. */
export type Connection = "panels" | "machines" | "payments" | "domains" | "taxes";

export interface Texts {
  /** What the page is called where it is not itself, such as in a list of results, and what is said of it there. */
  readonly title: string;
  readonly description: string;
  /** What kind of software it is. */
  readonly kind: string;
  /** Where one can go from here, and what a screen reader calls these ways. */
  readonly docs: string;
  readonly source: string;
  readonly demo: string;
  readonly menu: string;
  readonly status: (version: string) => string;
  readonly opening: Omit<Answer, "about"> & { readonly about: Parts };
  /** What the picture of the workbench shows, besides the names that its menu has in wsctl. */
  readonly workbench: Readonly<
    Record<
      | "income"
      | "customers"
      | "services"
      | "type"
      | "subject"
      | "customer"
      | "status"
      | "ticket"
      | "order"
      | "service"
      | "invoice"
      | "cancellation"
      | "unanswered"
      | "paid"
      | "failed"
      | "overdue"
      | "requested",
      string
    >
  >;
  readonly money: Answer & { readonly attempts: Readonly<Record<Attempt, string>>; readonly refused: string };
  readonly connections: Answer & {
    readonly kinds: Readonly<Record<Connection, string>>;
    /** With what they were never tried. */
    readonly untried: string;
  };
  readonly move: Answer & {
    readonly columns: Readonly<Record<"records" | "read" | "ready" | "wrong", string>>;
    readonly records: Readonly<Record<"customers" | "services" | "domains" | "invoices" | "tickets", string>>;
    readonly done: string;
    /** That the figures are made up. */
    readonly sample: string;
    readonly untried: string;
  };
  readonly licence: Answer & {
    readonly counts: Readonly<Record<"customers" | "services" | "invoices" | "fee", string>>;
  };
  readonly speed: { readonly heading: string; readonly about: string; readonly unit: string; readonly method: string };
  readonly end: Answer;
  /** Said at an address where nothing is. */
  readonly missing: string;
}

export const texts: Record<Language, Texts> = { en, "zh-Hans": zhHans, "zh-Hant": zhHant, ja, de, fr, "pt-BR": ptBR };
