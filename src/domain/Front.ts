/** The first page for visitors, and what stands around every page for customers, as the operator wants it. */
import { Array, Schema } from "effect";

import { Network } from "./Networks.ts";
import { expects } from "./Problem.ts";
import { WebAddress } from "./Text.ts";
import { FoundText, TranslatedLine, TranslatedNotes } from "./Translated.ts";

/** The pages that everyone may see, to which a menu can lead. */
export const MenuPage = Schema.Literals(["Store", "DomainSearch", "Help", "News", "Status"]);
export type MenuPage = typeof MenuPage.Type;

/** A link to a page of the operator, wherever that is. */
export const OwnLink = Schema.Struct({ label: TranslatedLine, url: WebAddress });

/** What a menu leads to, in the order in which it stands there. */
export const MenuEntry = Schema.TaggedUnion({ Page: { page: MenuPage }, Link: OwnLink.fields });
export type MenuEntry = typeof MenuEntry.Type;

export const Menu = Schema.Array(MenuEntry).check(
  Schema.isMaxLength(12),
  Schema.makeFilter((entries) => {
    const pages = Array.flatMap(entries, (entry) => (entry._tag === "Page" ? [entry.page] : []));
    return Array.dedupe(pages).length === pages.length;
  }, expects("unique")),
);

/** An account of the operator in a network. */
export const SocialAccount = Schema.Struct({ network: Network, url: WebAddress });

/** What the first page can have. */
export const StartPart = Schema.Literals(["headline", "panels", "domains", "products", "status", "news", "help"]);
export type StartPart = typeof StartPart.Type;

/** The parts of the first page in their order. One that is not shown keeps its place and what it says. */
export const StartParts = Schema.Array(Schema.Struct({ part: StartPart, isShown: Schema.Boolean })).check(
  Schema.makeFilter(
    (parts) => Array.dedupe(Array.map(parts, ({ part }) => part)).length === parts.length,
    expects("unique"),
  ),
);
export type StartParts = typeof StartParts.Type;

/** All that the first page can have, in the order of the operator. What the rules do not name comes last and is not shown. */
export const everyPart = (parts: StartParts): StartParts => [
  ...parts,
  ...Array.map(
    Array.difference(
      StartPart.literals,
      Array.map(parts, ({ part }) => part),
    ),
    (part) => ({ part, isShown: false }),
  ),
];

/** How many of the latest news the first page has. */
export const newsAtStart = 5;

/** What stands around every page. */
export const FramePart = Schema.Literals(["header", "menu", "links", "accounts", "footer"]);
export type FramePart = typeof FramePart.Type;

/** Whether each of them is shown. One that is not keeps what it says. */
export const FrameParts = Schema.Record(FramePart, Schema.Boolean);
export type FrameParts = typeof FrameParts.Type;

/** Everything on the pages that has a place of its own. */
export const PagePart = Schema.Literals([...FramePart.literals, ...StartPart.literals]);
export type PagePart = typeof PagePart.Type;

/** How much the parts of the first page have for visitors that are filled elsewhere. One without anything is not there. */
export const StartContents = Schema.Struct({
  /** Extensions with a price. */
  domains: Schema.Int,
  /** Groups with something for sale. */
  products: Schema.Int,
  /** The news that stand there at the moment. */
  news: Schema.Int,
});
export type StartContents = typeof StartContents.Type;

/** Something on the first page that the operator has written, such as why one should come to them. */
export const StartPanel = Schema.Struct({
  title: TranslatedLine,
  text: TranslatedNotes,
  url: Schema.NullOr(WebAddress),
});

/** What a visitor reads on the first page, in their language. */
export const StartView = Schema.Struct({
  headline: Schema.NullOr(FoundText),
  text: Schema.NullOr(FoundText),
  parts: Schema.Array(StartPart),
  panels: Schema.Array(
    Schema.Struct({ title: FoundText, text: Schema.NullOr(FoundText), url: Schema.NullOr(Schema.String) }),
  ),
});
export type StartView = typeof StartView.Type;

const LinkView = Schema.Struct({ label: FoundText, url: Schema.String });

/** What stands around every page for customers, in the language of the reader. */
export const FrameView = Schema.Struct({
  menu: Schema.Array(Schema.TaggedUnion({ Page: { page: MenuPage }, Link: LinkView.fields })),
  /** Texts above and below each page. */
  header: Schema.NullOr(FoundText),
  footer: Schema.NullOr(FoundText),
  links: Schema.Array(LinkView),
  /** Each with the name of its network, and the line by which that is drawn. */
  accounts: Schema.Array(Schema.Struct({ name: Schema.String, url: Schema.String, icon: Schema.String })),
  privacyUrl: Schema.NullOr(Schema.String),
});
export type FrameView = typeof FrameView.Type;
