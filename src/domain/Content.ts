/** What the operator publishes: announcements, the knowledge base, and the state of the network. */
import { DateTime, Predicate, Schema } from "effect";

import { AnnouncementId, ArticleId, CategoryId, NetworkIssueId, ServerId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { SearchTexts, SearchTextsView } from "./SearchTexts.ts";
import { OptionalLine } from "./Text.ts";
import { FoundText, TranslatedBody, TranslatedLine } from "./Translated.ts";
import { IssueKind, IssueStatus, Priority } from "./Vocabulary.ts";

const text = { title: TranslatedLine, body: TranslatedBody };
/** The same for a reader, in their language if there is one for it. */
const foundText = { title: FoundText, body: FoundText };

export const AnnouncementInput = Schema.Struct({
  ...text,
  published: Schema.Boolean,
  /** Nobody sees it before. */
  publishedAt: Schema.DateTimeUtc,
});
export type AnnouncementInput = typeof AnnouncementInput.Type;

export const AnnouncementRecord = Schema.Struct({ ...AnnouncementInput.fields, id: AnnouncementId });

export const AnnouncementView = Schema.Struct({
  ...foundText,
  id: AnnouncementId,
  publishedAt: Schema.DateTimeUtc,
});

/** A section of the knowledge base. */
export const CategoryInput = Schema.Struct({
  /** The section that it is in. */
  parentId: Schema.NullOr(CategoryId),
  name: TranslatedLine,
  /** Hides everything that is in it, too. */
  hidden: Schema.Boolean,
  position: Schema.Int,
});
export type CategoryInput = typeof CategoryInput.Type;

export const CategoryRecord = Schema.Struct({ ...CategoryInput.fields, id: CategoryId });

export const ArticleInput = Schema.Struct({
  ...text,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  categoryId: CategoryId,
  hidden: Schema.Boolean,
});
export type ArticleInput = typeof ArticleInput.Type;

/** A line in the list of articles that staff edit. */
export const StaffArticleEntry = Schema.Struct({
  id: ArticleId,
  categoryId: CategoryId,
  title: TranslatedLine,
  hidden: Schema.Boolean,
  updatedAt: Schema.DateTimeUtc,
  /** How often it was read, and how often it helped. */
  views: Schema.Int,
  useful: Schema.Int,
});

export const ArticleRecord = Schema.Struct({
  ...StaffArticleEntry.fields,
  body: TranslatedBody,
  searchTexts: SearchTexts,
});

export const ArticleFilter = Schema.Struct({
  categoryId: Schema.optionalKey(CategoryId),
  before: Schema.optionalKey(ArticleId),
});
export type ArticleFilter = typeof ArticleFilter.Type;

export const ArticleEntry = Schema.Struct({ id: ArticleId, title: FoundText });
export type ArticleEntry = typeof ArticleEntry.Type;

const section = { id: CategoryId, name: FoundText, articles: Schema.Array(ArticleEntry) };

/** A section as readers see it, with what is in it. */
export interface Section extends Schema.Struct.Type<typeof section> {
  readonly sections: ReadonlyArray<Section>;
}

interface SectionEncoded extends Schema.Struct.Encoded<typeof section> {
  readonly sections: ReadonlyArray<SectionEncoded>;
}

export const Section = Schema.Struct({
  ...section,
  sections: Schema.Array(Schema.suspend((): Schema.Codec<Section, SectionEncoded> => Section)),
});

export const ArticleView = Schema.Struct({
  ...foundText,
  searchTexts: SearchTextsView,
  id: ArticleId,
  updatedAt: Schema.DateTimeUtc,
  /** The sections that lead to it, the outermost first. */
  path: Schema.Array(Schema.Struct({ id: CategoryId, name: FoundText })),
});

/** What someone looks for in the knowledge base. */
export const Wanted = OptionalLine.check(Schema.isMaxLength(100));

/** Tells about an outage or maintenance. */
export const NetworkIssueInput = Schema.Struct({
  ...text,
  kind: IssueKind,
  serverId: Schema.NullOr(ServerId),
  priority: Priority,
  status: IssueStatus,
  startsAt: Schema.DateTimeUtc,
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
}).check(
  fitting(
    "endsAt",
    "end_after_start",
    ({ endsAt, startsAt }) => Predicate.isNull(endsAt) || DateTime.isGreaterThanOrEqualTo(endsAt, startsAt),
  ),
);
export type NetworkIssueInput = typeof NetworkIssueInput.Type;

export const NetworkIssueRecord = Schema.Struct({ ...NetworkIssueInput.fields, id: NetworkIssueId });

/** The names of servers are no business of visitors. */
export const NetworkIssueView = Schema.Struct({
  ...foundText,
  id: NetworkIssueId,
  kind: IssueKind,
  priority: Priority,
  status: IssueStatus,
  startsAt: Schema.DateTimeUtc,
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
});
