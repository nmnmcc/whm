/** What is new, for programs that people let ask for it: Atom, as RFC 4287 describes it, which every feed reader knows. */
import { Array, DateTime, Effect, pipe, Stream, String } from "effect";
import { Xml } from "effect/encoding";

import type { NetworkIssueId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { beginningOf } from "#domain/Markdown";
import type { Found } from "#domain/Translated";
import { catalogs } from "#localization/Catalogs";

import * as Announcements from "./Announcements.ts";
import * as ICalendar from "./ICalendar.ts";
import { drawn } from "./mail/Passage.ts";
import * as Network from "./Network.ts";
import { Office } from "./Operation.ts";
import type { Reader } from "./Readers.ts";
import { announcementPage, issuePage, networkFeed, networkPage, newsFeed, newsPage } from "./Site.ts";

interface Entry {
  readonly id: string;
  readonly title: Found;
  /** As HTML. */
  readonly body: Found;
  readonly page: URL;
  readonly publishedAt: DateTime.Utc | null;
  readonly updatedAt: DateTime.Utc;
}

const element = (
  name: string,
  attributes: Xml.Element["attributes"],
  ...children: Xml.Element["children"]
): Xml.Element => ({
  name,
  attributes,
  children,
});

/** XML cannot hold some characters that are in no text on purpose. */
const readable = String.replaceAll(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, "");

const worded = (name: string, { language, text }: Found, type: "html" | "text") =>
  element(name, { type, "xml:lang": language }, readable(text));

const moment = (name: string, at: DateTime.Utc) => element(name, {}, DateTime.formatIso(at));

const write = ({
  entries,
  language,
  page,
  self,
  title,
}: {
  readonly title: string;
  readonly language: Language;
  /** The page that says the same, and where the feed itself is. */
  readonly page: URL;
  readonly self: URL;
  readonly entries: ReadonlyArray<Entry>;
}) =>
  Effect.gen(function* () {
    const { now, settings } = yield* Office;
    const feed = element(
      "feed",
      { xmlns: "http://www.w3.org/2005/Atom", "xml:lang": language },
      element("id", {}, self.href),
      element("title", {}, readable(title)),
      moment(
        "updated",
        Array.match(entries, {
          onEmpty: () => now,
          onNonEmpty: (all) =>
            Array.max(
              Array.map(all, ({ updatedAt }) => updatedAt),
              DateTime.Order,
            ),
        }),
      ),
      element("author", {}, element("name", {}, readable(settings.companyName))),
      element("link", { rel: "self", type: "application/atom+xml", href: self.href }),
      element("link", { rel: "alternate", type: "text/html", href: page.href }),
      ...Array.map(entries, (entry) =>
        element(
          "entry",
          {},
          element("id", {}, `urn:uuid:${entry.id}`),
          worded("title", entry.title, "text"),
          element("link", { rel: "alternate", type: "text/html", href: entry.page.href }),
          ...(entry.publishedAt === null ? [] : [moment("published", entry.publishedAt)]),
          moment("updated", entry.updatedAt),
          worded("content", entry.body, "html"),
        ),
      ),
    );
    return yield* pipe(
      Stream.fromIterable(Xml.toEvents(feed)),
      Stream.pipeThroughChannel(Xml.encodeString()),
      Stream.mkString,
      Effect.map((xml) => `<?xml version="1.0" encoding="utf-8"?>${xml}`),
      Effect.orDie,
    );
  });

/** The latest news in a language, or in another one where there is none in it. */
export const news = Effect.fn("Feeds.news")(function* (language: Language) {
  const { settings } = yield* Office;
  const { entries } = yield* Announcements.shown({ language, customer: null }, { place: "feed" });
  return yield* write({
    title: catalogs[language].feed.news(settings.companyName),
    language,
    page: yield* newsPage,
    self: yield* newsFeed(language),
    entries: yield* Effect.forEach(entries, ({ body, id, publishedAt, title, updatedAt }) =>
      Effect.gen(function* () {
        return {
          id,
          title,
          body: { ...body, text: (yield* drawn(body.text, { isOwn: true })).html },
          page: yield* announcementPage(id),
          publishedAt,
          // What was written before its day is new on that day.
          updatedAt: DateTime.max(publishedAt, updatedAt),
        };
      }),
    ),
  });
});

/** What is wrong with the network or planned for it. An entry is new again whenever its state has changed. */
export const network = Effect.fn("Feeds.network")(function* (reader: Reader) {
  const { language } = reader;
  const { settings } = yield* Office;
  const { feed, vocabulary } = catalogs[language];
  return yield* write({
    title: feed.network(settings.companyName),
    language,
    page: yield* networkPage,
    self: yield* networkFeed(language),
    entries: yield* Effect.forEach(yield* Network.news(reader), ({ body, id, status, title, updatedAt }) =>
      Effect.gen(function* () {
        return {
          id,
          title: { ...title, text: feed.issue(title.text, vocabulary.issueStatus[status]) },
          body: { ...body, text: (yield* drawn(body.text, { isOwn: true })).html },
          page: yield* issuePage(id),
          publishedAt: null,
          updatedAt,
        };
      }),
    ),
  });
});

/** So much of a text finds room in a calendar. The page has the rest. */
const longest = 500;

/** The planned work for calendar programs, all of it or only one. */
export const maintenance = Effect.fn("Feeds.maintenance")(function* (reader: Reader, only?: NetworkIssueId) {
  const { settings } = yield* Office;
  const found = yield* Network.maintenance(reader, only);
  return yield* ICalendar.write(
    catalogs[reader.language].feed.maintenance(settings.companyName),
    yield* Effect.forEach(found, ({ body, endsAt, server, startsAt, title, ...event }) =>
      Effect.map(issuePage(event.id), (page) => ({
        ...event,
        page,
        title: title.text,
        description: beginningOf(body, longest),
        location: server,
        time: { _tag: "Moments", from: startsAt, until: endsAt } as const,
      })),
    ),
  );
});
