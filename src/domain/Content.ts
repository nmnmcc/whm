/** What the operator publishes: announcements, the knowledge base, and the state of the network. */
import { DateTime, Predicate, Schema, Struct } from "effect";

import { DownloadEntry } from "./Downloads.ts";
import { AnnouncementId, ArticleId, CategoryId, NetworkIssueId, ServerId, ServiceId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { fitting } from "./Problem.ts";
import { SearchTexts, SearchTextsView } from "./SearchTexts.ts";
import { ServerHealth } from "./Servers.ts";
import { Line, OptionalLine, Tag, Tags } from "./Text.ts";
import { FoundText, TranslatedBody, TranslatedLine } from "./Translated.ts";
import { IssueKind, IssueStatus, Priority, Readers } from "./Vocabulary.ts";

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

/** A month on the clocks of the operator, such as `2026-01`. */
export const NewsMonth = Schema.String.check(Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])$/));

export const AnnouncementFilter = Schema.Struct({
  month: Schema.optionalKey(NewsMonth),
  before: Schema.optionalKey(AnnouncementId),
});
export type AnnouncementFilter = typeof AnnouncementFilter.Type;

/** A month with news, and how many there are. */
export const AnnouncementMonth = Schema.Struct({ month: NewsMonth, announcements: Schema.Int });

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

export const CategoryRecord = Schema.Struct({ ...CategoryInput.fields, id: CategoryId });

export const ArticleInput = Schema.Struct({
  ...text,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  categoryId: CategoryId,
  readers: Readers,
  /** Those with small numbers come first in their section, and equal ones by their titles. */
  position: Schema.Int,
  tags: Tags,
});
export type ArticleInput = typeof ArticleInput.Type;

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

/** How often an article was read, how often it helped, and how often it did not. */
export const ArticleCounts = Schema.Struct({ views: Count, useful: Count, useless: Count });
export type ArticleCounts = typeof ArticleCounts.Type;

export const ArticleRecord = Schema.Struct({
  ...ArticleInput.fields,
  searchTexts: SearchTexts,
  ...ArticleCounts.fields,
  id: ArticleId,
  updatedAt: Schema.DateTimeUtc,
});

/** A line in the list of articles that staff edit. */
export const StaffArticleEntry = ArticleRecord.mapFields(Struct.omit(["body", "searchTexts"]));

export const ArticleFilter = Schema.Struct({
  categoryId: Schema.optionalKey(CategoryId),
  before: Schema.optionalKey(ArticleId),
});
export type ArticleFilter = typeof ArticleFilter.Type;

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

/** Whether trouble is still ahead, is there now, or is over. */
export const IssuePhase = Schema.Literals(["planned", "current", "over"]);
export type IssuePhase = typeof IssuePhase.Type;

/** Work that was planned is over at its end, whether or not somebody says so. All else lasts until it is resolved. */
export const phaseOf = (
  { endsAt, startsAt, status }: Pick<NetworkIssueInput, "endsAt" | "startsAt" | "status">,
  now: DateTime.Utc,
): IssuePhase =>
  status === "resolved" ||
  (status === "scheduled" && Predicate.isNotNull(endsAt) && DateTime.isLessThanOrEqualTo(endsAt, now))
    ? "over"
    : DateTime.isGreaterThan(startsAt, now)
      ? "planned"
      : "current";

export const NetworkIssueView = Schema.Struct({
  ...foundText,
  id: NetworkIssueId,
  kind: IssueKind,
  phase: IssuePhase,
  /** The public name of the server that it is about, if it has one. */
  server: Schema.NullOr(Line),
  priority: Priority,
  status: IssueStatus,
  startsAt: Schema.DateTimeUtc,
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type NetworkIssueView = typeof NetworkIssueView.Type;

/** What is wrong, or soon will be, with the server of some services of a customer. */
export const ServiceIssue = Schema.Struct({ ...NetworkIssueView.fields, services: Schema.Array(ServiceId) });
export type ServiceIssue = typeof ServiceIssue.Type;

/** The same in short, as every page tells of it, with the services of the reader that it concerns. */
export const IssueNotice = Schema.Struct(
  Struct.pick(ServiceIssue.fields, ["id", "title", "kind", "phase", "startsAt", "services"]),
);
export type IssueNotice = typeof IssueNotice.Type;

/** A server as the page with the state of the network shows it. */
export const NetworkServer = Schema.Struct({ id: ServerId, name: Line, ...ServerHealth.fields });
export type NetworkServer = typeof NetworkServer.Type;
