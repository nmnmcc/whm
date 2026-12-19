/** What the operator publishes, in every language, for the staff who write it. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  AnnouncementInput,
  AnnouncementRecord,
  ArticleFilter,
  ArticleInput,
  ArticleRecord,
  CategoryInput,
  CategoryRecord,
  NetworkIssueInput,
  NetworkIssueRecord,
  StaffArticleEntry,
} from "../Content.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AnnouncementId, ArticleId, CategoryId, NetworkIssueId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const announcement = { id: AnnouncementId };
const category = { id: CategoryId };
const article = { id: ArticleId };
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
    }),
    HttpApiEndpoint.put("editAnnouncement", "/announcements/:id", {
      params: announcement,
      payload: AnnouncementInput,
      error,
    }),
    HttpApiEndpoint.delete("removeAnnouncement", "/announcements/:id", { params: announcement, error }),
    HttpApiEndpoint.get("categories", "/categories", { success: Schema.Array(CategoryRecord), error }),
    HttpApiEndpoint.post("addCategory", "/categories", { payload: CategoryInput, success: CategoryId, error }),
    HttpApiEndpoint.put("editCategory", "/categories/:id", { params: category, payload: CategoryInput, error }),
    HttpApiEndpoint.delete("removeCategory", "/categories/:id", { params: category, error }),
    HttpApiEndpoint.get("articles", "/articles", { query: ArticleFilter, success: Page(StaffArticleEntry), error }),
    HttpApiEndpoint.post("addArticle", "/articles", { payload: ArticleInput, success: ArticleId, error }),
    HttpApiEndpoint.get("article", "/articles/:id", { params: article, success: ArticleRecord, error }),
    HttpApiEndpoint.put("editArticle", "/articles/:id", { params: article, payload: ArticleInput, error }),
    HttpApiEndpoint.delete("removeArticle", "/articles/:id", { params: article, error }),
    HttpApiEndpoint.get("networkIssues", "/network-issues", {
      query: { before: Schema.optionalKey(NetworkIssueId) },
      success: Page(NetworkIssueRecord),
      error,
    }),
    HttpApiEndpoint.post("addNetworkIssue", "/network-issues", {
      payload: NetworkIssueInput,
      success: NetworkIssueId,
      error,
    }),
    HttpApiEndpoint.put("editNetworkIssue", "/network-issues/:id", {
      params: networkIssue,
      payload: NetworkIssueInput,
      error,
    }),
    HttpApiEndpoint.delete("removeNetworkIssue", "/network-issues/:id", { params: networkIssue, error }),
  )
  .annotate(NeedsOfStaff, "content")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
