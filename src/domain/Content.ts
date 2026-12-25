/** What the operator publishes to be read: announcements and the knowledge base. */
import { Schema, Struct } from "effect";

import { ArticleSource, ArticleText } from "./ArticleTexts.ts";
import { CalendarDate, Month } from "./CalendarDate.ts";
import { DownloadEntry } from "./Downloads.ts";
import { AdminId, AnnouncementId, ArticleId, CategoryId, NetworkIssueId, PriceChangeId, ProductId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { SearchTexts, SearchTextsView } from "./SearchTexts.ts";
import { OptionalLine, Tag, Tags } from "./Text.ts";
import { FoundText, TranslatedBody, TranslatedLine } from "./Translated.ts";
import { TranslationState } from "./Translations.ts";
import { NewsPlace, OutdatedText, Readers } from "./Vocabulary.ts";

const text = { title: TranslatedLine, body: TranslatedBody };
/** The same for a reader, in their language if there is one for it. */
const foundText = { title: FoundText, body: FoundText };

/** Readers do not see a draft, see something that is planned from its time on, and see what is published. */
export const Publication = Schema.Literals(["draft", "planned", "published"]);
export type Publication = typeof Publication.Type;

/** For whom news can be. What is only for staff is a draft. */
export const NewsReaders = Readers.pick(["everyone", "customers"]);
export type NewsReaders = typeof NewsReaders.Type;

/** What news tells of, such as a product that is new. */
export const NewsSubject = Schema.TaggedUnion({
  Product: { id: ProductId },
  PriceChange: { id: PriceChangeId },
  NetworkIssue: { id: NetworkIssueId },
});
export type NewsSubject = typeof NewsSubject.Type;

export const AnnouncementInput = Schema.Struct({
  ...text,
  /** Nobody but staff sees it before. Without a time it is a draft. */
  publishedAt: Schema.NullOr(Schema.DateTimeUtc),
  readers: NewsReaders,
  /** Where it is shown. Whoever has its address reads it anyway. */
  places: Schema.UniqueArray(NewsPlace),
  subject: Schema.NullOr(
    Schema.Struct({
      of: NewsSubject,
      /** Whether the news is published together with it, unless its own time comes first. */
      isAwaited: Schema.Boolean,
    }),
  ),
});
export type AnnouncementInput = typeof AnnouncementInput.Type;

/** What news tells of, as staff know it. */
export const NewsSubjectView = Schema.Struct({
  of: NewsSubject,
  /** Null if it has none of its own, or if whoever asks may not see it. */
  name: Schema.NullOr(TranslatedLine),
  /** The day from which it holds or begins, if it has one. */
  day: Schema.NullOr(CalendarDate),
  /** Whether readers know of it already, so that nothing can be published together with it any more. */
  isOut: Schema.Boolean,
});
export type NewsSubjectView = typeof NewsSubjectView.Type;

export const AnnouncementRecord = Schema.Struct({
  ...AnnouncementInput.fields,
  id: AnnouncementId,
  /** Whether readers see it now, as its time says. */
  state: Publication,
  /** How often it was read. Whoever reads it several times a day counts once. */
  views: Schema.Int,
  /** Who of the staff has written it, as long as they have an account. */
  author: Schema.NullOr(Schema.String),
  about: Schema.NullOr(NewsSubjectView),
});
export type AnnouncementRecord = typeof AnnouncementRecord.Type;

/** A line in the list of the news that staff write. */
export const StaffAnnouncementEntry = AnnouncementRecord.mapFields(Struct.omit(["body", "places", "subject"]));
export type StaffAnnouncementEntry = typeof StaffAnnouncementEntry.Type;

export const StaffAnnouncementFilter = Schema.Struct({
  state: Schema.optionalKey(Publication),
  /** Words that are in the title or the text, in any language. */
  search: Schema.optionalKey(OptionalLine),
  /** Only with a text in this language. */
  language: Schema.optionalKey(Language),
  /** Only what was published in this month, or will be. */
  month: Schema.optionalKey(Month),
  /** Only what one of the staff has written. */
  writer: Schema.optionalKey(AdminId),
  before: Schema.optionalKey(AnnouncementId),
});
export type StaffAnnouncementFilter = typeof StaffAnnouncementFilter.Type;

export const AnnouncementView = Schema.Struct({
  ...foundText,
  id: AnnouncementId,
  publishedAt: Schema.DateTimeUtc,
});

/** An announcement as its page has it, with what else is to be read. */
export const AnnouncementPage = Schema.Struct({
  ...AnnouncementView.fields,
  /** Who of the staff has written it, as long as they have an account. */
  author: Schema.NullOr(Schema.String),
  /** Two that came after it at most, and those before it, the latest first. */
  others: Schema.Array(Schema.Struct({ id: AnnouncementId, title: FoundText, publishedAt: Schema.DateTimeUtc })),
});

export const AnnouncementFilter = Schema.Struct({
  month: Schema.optionalKey(Month),
  before: Schema.optionalKey(AnnouncementId),
});
export type AnnouncementFilter = typeof AnnouncementFilter.Type;

/** A month on the clocks of the operator with news, and how many there are. */
export const AnnouncementMonth = Schema.Struct({ month: Month, announcements: Schema.Int });

/** How many announcements there are in each state and each month, and who has written them. */
export const AnnouncementFigures = Schema.Struct({
  all: Schema.Int,
  states: Schema.Record(Publication, Schema.Int),
  months: Schema.Array(AnnouncementMonth),
  writers: Schema.Array(Schema.Struct({ id: AdminId, name: Schema.String })),
});
export type AnnouncementFigures = typeof AnnouncementFigures.Type;

/** A section of the knowledge base. */
export const CategoryInput = Schema.Struct({
  /** The section that it is in. */
  parentId: Schema.NullOr(CategoryId),
  name: TranslatedLine,
  /** Nobody sees more of what is in it than of the section itself. */
  readers: Readers,
  position: Schema.Int,
});
export type CategoryInput = typeof CategoryInput.Type;

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

/** How many of something are for whom. */
const ForReaders = Schema.Struct({ everyone: Count, customers: Count, nobody: Count } satisfies Record<
  Readers,
  unknown
>);

export const CategoryRecord = Schema.Struct({
  ...CategoryInput.fields,
  id: CategoryId,
  /** What stands in the section itself, and not in one within it, by whom it is for. */
  articles: ForReaders,
  /** A file for those who have certain products is for customers. */
  files: ForReaders,
});
export type CategoryRecord = typeof CategoryRecord.Type;

/** What there is to say of an article besides its texts. */
export const ArticleSettings = Schema.Struct({
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  categoryId: CategoryId,
  readers: Readers,
  /** Those with small numbers come first in their section, and equal ones by their titles. */
  position: Schema.Int,
  tags: Tags,
  /** Nobody but staff sees it before. Without a time it is a draft. */
  publishedAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type ArticleSettings = typeof ArticleSettings.Type;

export const ArticleInput = Schema.Struct({
  ...text,
  ...ArticleSettings.fields,
});
export type ArticleInput = typeof ArticleInput.Type;

/** How often an article was read, how often it helped, and how often it did not. */
export const ArticleCounts = Schema.Struct({ views: Count, useful: Count, useless: Count });
export type ArticleCounts = typeof ArticleCounts.Type;

/** When something was written, and by whom, unless they are no administrator any more. */
/** An article in one language, as it is written by now: how far it has come, and what of it readers do not see yet. */
export const ArticleTranslation = Schema.Struct({
  language: Language,
  /** One that is outdated lacks what was changed in the original since. */
  state: TranslationState,
  /** How many paragraphs of the original it has as they are now, and how many there are. */
  paragraphs: Schema.Struct({ current: Schema.Int, all: Schema.Int }),
  /** What it was translated from. The original has none, and neither has a language without a text. */
  source: Schema.NullOr(ArticleSource),
  /** Who has changed it last. */
  written: Schema.NullOr(Schema.Struct({ changedAt: Schema.DateTimeUtc, admin: Schema.NullOr(Schema.String) })),
  /** What was saved and is not published. All the rest is said of it, if there is one. */
  draft: Schema.NullOr(ArticleText.mapFields(Struct.pick(["title", "body"]))),
});
export type ArticleTranslation = typeof ArticleTranslation.Type;

export const ArticleRecord = Schema.Struct({
  ...ArticleInput.fields,
  /** Whether readers see it now, as its time says. */
  state: Publication,
  searchTexts: SearchTexts,
  ...ArticleCounts.fields,
  id: ArticleId,
  updatedAt: Schema.DateTimeUtc,
  /** Every language, also those without a text. One of them is the original, from which the others are translated. */
  translations: Schema.Array(ArticleTranslation),
  /** What readers get in a language whose translation is outdated, as the settings have it. */
  whileOutdated: OutdatedText,
});
export type ArticleRecord = typeof ArticleRecord.Type;

/** A line in the list of articles that staff edit. */
export const StaffArticleEntry = Schema.Struct({
  ...ArticleRecord.mapFields(Struct.omit(["body", "position", "searchTexts", "tags", "translations", "whileOutdated"]))
    .fields,
  /** The languages in which there is a text, and whether the original says something else by now. */
  languages: Schema.Array(Schema.Struct({ language: Language, isOutdated: Schema.Boolean })),
});
export type StaffArticleEntry = typeof StaffArticleEntry.Type;

/** What can be asked of an article: whether readers see it, will see it, or do not, and whether a translation is outdated. */
export const ArticleState = Schema.Literals([...Publication.literals, "outdated"]);
export type ArticleState = typeof ArticleState.Type;

export const ArticleFilter = Schema.Struct({
  /** Words in its titles, its tags or its texts. */
  search: Schema.optionalKey(OptionalLine),
  state: Schema.optionalKey(ArticleState),
  categoryId: Schema.optionalKey(CategoryId),
  readers: Schema.optionalKey(Readers),
  /** Only those with a text in this language. */
  language: Schema.optionalKey(Language),
  /** Who has written the original. */
  writer: Schema.optionalKey(AdminId),
  before: Schema.optionalKey(ArticleId),
});
export type ArticleFilter = typeof ArticleFilter.Type;

/** How many articles there are, and who has written them. */
export const ArticleFigures = Schema.Struct({
  all: Schema.Int,
  states: Schema.Struct({
    draft: Schema.Int,
    planned: Schema.Int,
    published: Schema.Int,
    outdated: Schema.Int,
  } satisfies Record<ArticleState, unknown>),
  writers: Schema.Array(Schema.Struct({ id: AdminId, name: Schema.String })),
});
export type ArticleFigures = typeof ArticleFigures.Type;

/** A line in the lists that readers see. */
export const ArticleEntry = Schema.Struct({
  id: ArticleId,
  title: FoundText,
  updatedAt: Schema.DateTimeUtc,
  /** How often it was read. */
  views: Count,
});
export type ArticleEntry = typeof ArticleEntry.Type;

/** The outermost of the categories that something is in. */
const place = { category: FoundText };

/** What somebody looked for. */
export const Findings = Schema.Struct({
  articles: Schema.Array(Schema.Struct({ ...ArticleEntry.fields, ...place })),
  downloads: Schema.Array(Schema.Struct({ ...DownloadEntry.fields, ...place })),
});
export type Findings = typeof Findings.Type;

/** Of what somebody looks for in the help and in their tickets, one sort. */
export const FindingKind = Schema.Literals(["articles", "files", "tickets"]);
export type FindingKind = typeof FindingKind.Type;

const section = {
  id: CategoryId,
  name: FoundText,
  articles: Schema.Array(ArticleEntry),
  downloads: Schema.Array(DownloadEntry),
};

/** A section as readers see it, with what is in it. */
export interface Section extends Schema.Struct.Type<typeof section> {
  readonly sections: ReadonlyArray<Section>;
}

/** A section as it is sent. */
export interface SectionEncoded extends Schema.Struct.Encoded<typeof section> {
  readonly sections: ReadonlyArray<SectionEncoded>;
}

export const Section = Schema.Struct({
  ...section,
  sections: Schema.Array(Schema.suspend((): Schema.Codec<Section, SectionEncoded> => Section)),
});

/** The sections that lead to something, the outermost first. */
const Path = Schema.Array(Schema.Struct({ id: CategoryId, name: FoundText }));

/** One section, and where it is. */
export const SectionView = Schema.Struct({ section: Section, path: Path });

export const ArticleView = Schema.Struct({
  ...foundText,
  searchTexts: SearchTextsView,
  id: ArticleId,
  updatedAt: Schema.DateTimeUtc,
  path: Path,
  tags: Schema.Array(Tag),
  /** Articles that have the most of its tags. */
  related: Schema.Array(ArticleEntry),
  /** The files to which its text has links, as far as the reader can have them. */
  files: Schema.Array(DownloadEntry),
  /** How many readers have said that it helped, and how many that it did not. */
  votes: Schema.Struct({ useful: Count, useless: Count }),
});

/** What someone looks for in the knowledge base. */
export const Wanted = OptionalLine.check(Schema.isMaxLength(100));

/** What readers have looked for and not found in the last thirty days. Nobody learns who it was. */
export const MissedSearch = Schema.Struct({
  search: Schema.String,
  /** The language in which they read. */
  language: Language,
  times: Schema.Int,
  lastAt: Schema.DateTimeUtc,
});
export type MissedSearch = typeof MissedSearch.Type;
