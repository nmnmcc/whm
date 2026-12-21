/** Files that staff keep with an account, such as a contract. The customer sees those that are shared. */
import { Schema } from "effect";

import { CustomerFileId } from "./Ids.ts";
import { Colleague } from "./Support.ts";
import { Line } from "./Text.ts";

export const FileInput = Schema.Struct({
  title: Line.check(Schema.isMaxLength(200)),
  /** Whether the customer sees it. */
  shared: Schema.Boolean,
});
export type FileInput = typeof FileInput.Type;

/** What the customer sees of one. */
export const OwnFileView = Schema.Struct({
  id: CustomerFileId,
  title: Schema.String,
  name: Schema.String,
  size: Schema.Int,
  createdAt: Schema.DateTimeUtc,
});
export type OwnFileView = typeof OwnFileView.Type;

export const AccountFileView = Schema.Struct({
  ...OwnFileView.fields,
  shared: Schema.Boolean,
  /** Nobody is named for a file of someone who has gone. */
  author: Schema.NullOr(Colleague),
});
export type AccountFileView = typeof AccountFileView.Type;
