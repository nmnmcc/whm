/** What the operator publishes, in every language, for the staff who write it. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  AnnouncementInput,
  AnnouncementRecord,
  ArticleCounts,
  ArticleFilter,
  ArticleInput,
  ArticleRecord,
  CategoryInput,
  CategoryRecord,
  NetworkIssueInput,
  NetworkIssueRecord,
  StaffArticleEntry,
} from "../Content.ts";
import { DownloadFilter, DownloadInput, DownloadRecord } from "../Downloads.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AnnouncementId, ArticleId, CategoryId, DownloadId, NetworkIssueId, PictureId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { PictureView } from "../Pictures.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { FilesFor, OnlyFiles, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const announcement = { id: AnnouncementId };
const category = { id: CategoryId };
const article = { id: ArticleId };
const download = { id: DownloadId };
const picture = { id: PictureId };
const networkIssue = { id: NetworkIssueId };

export class StaffContentApi extends HttpApiGroup.make("staffContent")
  .add(
    HttpApiEndpoint.get("announcements", "/announcements", {
      query: { before: Schema.optionalKey(AnnouncementId) },
      success: Page(AnnouncementRecord),
      error,
    }),
    HttpApiEndpoint.post("addAnnouncement", "/announcements", {
      payload: AnnouncementInput,
      success: AnnouncementId,
      error,
    }).annotate(NeedsOfStaff, "content.change"),
    HttpApiEndpoint.put("editAnnouncement", "/announcements/:id", {
      params: announcement,
      payload: AnnouncementInput,
      error,
    }).annotate(NeedsOfStaff, "content.change"),
    HttpApiEndpoint.delete("removeAnnouncement", "/announcements/:id", { params: announcement, error }).annotate(
      NeedsOfStaff,
      "content.delete",
    ),
    HttpApiEndpoint.get("categories", "/categories", { success: Schema.Array(CategoryRecord), error }),
    HttpApiEndpoint.post("addCategory", "/categories", { payload: CategoryInput, success: CategoryId, error }).annotate(
      NeedsOfStaff,
      "content.change",
    ),
    HttpApiEndpoint.put("editCategory", "/categories/:id", {
      params: category,
      payload: CategoryInput,
      error,
    }).annotate(NeedsOfStaff, "content.change"),
    HttpApiEndpoint.delete("removeCategory", "/categories/:id", { params: category, error }).annotate(
      NeedsOfStaff,
      "content.delete",
    ),
    HttpApiEndpoint.get("articles", "/articles", { query: ArticleFilter, success: Page(StaffArticleEntry), error }),
    HttpApiEndpoint.post("addArticle", "/articles", { payload: ArticleInput, success: ArticleId, error }).annotate(
      NeedsOfStaff,
      "content.change",
    ),
    HttpApiEndpoint.get("article", "/articles/:id", { params: article, success: ArticleRecord, error }),
    HttpApiEndpoint.put("editArticle", "/articles/:id", { params: article, payload: ArticleInput, error }).annotate(
      NeedsOfStaff,
      "content.change",
    ),
    HttpApiEndpoint.delete("removeArticle", "/articles/:id", { params: article, error }).annotate(
      NeedsOfStaff,
      "content.delete",
    ),
    HttpApiEndpoint.put("setArticleCounts", "/articles/:id/counts", {
      params: article,
      payload: ArticleCounts,
      error,
    }).annotate(NeedsOfStaff, "content.change"),
    HttpApiEndpoint.get("downloads", "/downloads", { query: DownloadFilter, success: Page(DownloadRecord), error }),
    /** Takes one file, unless `url` says where it is. */
    HttpApiEndpoint.post("addDownload", "/downloads", {
      payload: withFiles(DownloadInput),
      success: DownloadId,
      error,
    })
      .annotate(NeedsOfStaff, "content.change")
      .annotate(FilesFor, "downloads")
      .middleware(UploadLimit),
    HttpApiEndpoint.get("download", "/downloads/:id", { params: download, success: DownloadRecord, error }),
    /** Without a file and an address it keeps the file that it has. */
    HttpApiEndpoint.put("editDownload", "/downloads/:id", {
      params: download,
      payload: withFiles(DownloadInput),
      error,
    })
      .annotate(NeedsOfStaff, "content.change")
      .annotate(FilesFor, "downloads")
      .middleware(UploadLimit),
    HttpApiEndpoint.delete("removeDownload", "/downloads/:id", { params: download, error }).annotate(
      NeedsOfStaff,
      "content.delete",
    ),
    HttpApiEndpoint.get("pictures", "/pictures", {
      query: { before: Schema.optionalKey(PictureId) },
      success: Page(PictureView),
      error,
    }),
    HttpApiEndpoint.post("addPictures", "/pictures", { payload: OnlyFiles, success: Schema.Array(PictureId), error })
      .annotate(NeedsOfStaff, "content.change")
      .annotate(FilesFor, "pictures")
      .middleware(UploadLimit),
    HttpApiEndpoint.delete("removePicture", "/pictures/:id", { params: picture, error }).annotate(
      NeedsOfStaff,
      "content.delete",
    ),
    HttpApiEndpoint.get("networkIssues", "/network-issues", {
      query: { before: Schema.optionalKey(NetworkIssueId) },
      success: Page(NetworkIssueRecord),
      error,
    }),
    HttpApiEndpoint.post("addNetworkIssue", "/network-issues", {
      payload: NetworkIssueInput,
      success: NetworkIssueId,
      error,
    }).annotate(NeedsOfStaff, "content.change"),
    HttpApiEndpoint.put("editNetworkIssue", "/network-issues/:id", {
      params: networkIssue,
      payload: NetworkIssueInput,
      error,
    }).annotate(NeedsOfStaff, "content.change"),
    HttpApiEndpoint.delete("removeNetworkIssue", "/network-issues/:id", { params: networkIssue, error }).annotate(
      NeedsOfStaff,
      "content.delete",
    ),
  )
  .annotate(AreaOfStaff, "content")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
