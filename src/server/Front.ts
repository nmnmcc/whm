/**
 * The first page for visitors, and what stands around the pages for customers, in the language of whoever reads them.
 */
import { Array, Effect } from "effect";

import type { FrameView, MenuEntry, StartView } from "#domain/Front";
import type { Language } from "#domain/Language";
import { nameOfNetwork } from "#domain/Networks";
import type { Settings } from "#domain/Settings";
import { find, type Found, type Translated } from "#domain/Translated";

import { iconOf } from "./look/Networks.ts";
import { Office } from "./Operation.ts";

/** Texts of the operator: those that have to be there, and those that may be missing. */
const reading = (language: Language, settings: Settings) => {
  const possibly = (text: Translated): Found | null => find(text, [language, settings.language]) ?? null;
  return { possibly, surely: (text: Translated): Found => possibly(text) ?? { text: "", language } };
};

export const frameOf = (settings: Settings, language: Language): FrameView => {
  const { possibly, surely } = reading(language, settings);
  const linked = ({ label, url }: { readonly label: Translated; readonly url: URL }) => ({
    label: surely(label),
    url: url.href,
  });
  return {
    menu: Array.map(settings.menu, (entry: MenuEntry) =>
      entry._tag === "Page" ? entry : { _tag: entry._tag, ...linked(entry) },
    ),
    header: possibly(settings.pageHeader),
    footer: possibly(settings.pageFooter),
    links: Array.map(settings.footerLinks, linked),
    accounts: Array.map(settings.socialAccounts, ({ network, url }) => ({
      name: nameOfNetwork(network),
      url: url.href,
      icon: iconOf(network),
    })),
    privacyUrl: settings.privacyUrl?.href ?? null,
  };
};

/** What visitors read while the pages are closed. */
export const closedIn = ({ language, maintenanceText }: Settings, reader: Language) => ({
  text: find(maintenanceText, [reader, language]) ?? null,
});

/** What the operator has written for the first page. */
export const start = Effect.fn("Front.start")(function* (language: Language) {
  const { settings } = yield* Office;
  const { possibly, surely } = reading(language, settings);
  return {
    headline: possibly(settings.startHeadline),
    text: possibly(settings.startText),
    parts: settings.startParts,
    panels: Array.map(settings.startPanels, ({ text, title, url }) => ({
      title: surely(title),
      text: possibly(text),
      url: url?.href ?? null,
    })),
  } satisfies StartView;
});
