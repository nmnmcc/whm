/** The first page for visitors, and what stands around every page for customers, as the operator wants it. */
import { Array, Schema } from "effect";

import { Network } from "./Networks.ts";
import { expects } from "./Problem.ts";
import { Line, WebAddress } from "./Text.ts";
import { FoundText, inEach, TranslatedLine, TranslatedNotes } from "./Translated.ts";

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
export const StartPart = Schema.Literals(["panels", "domains", "products", "news", "help"]);
export type StartPart = typeof StartPart.Type;

/** Something on the first page that the operator has written, such as why one should come to them. */
export const StartPanel = Schema.Struct({
  title: TranslatedLine,
  text: TranslatedNotes,
  url: Schema.NullOr(WebAddress),
});

/** A line that may be missing in every language. Then the one of wsctl stands there. */
export const MaybeLine = inEach(Line);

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
