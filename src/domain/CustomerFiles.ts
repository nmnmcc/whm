/** Files of an account, such as a contract. Staff keep them there, and customers send some. */
import { Schema } from "effect";

import { CalendarDate, Year } from "./CalendarDate.ts";
import { CustomerFileId, ServiceId } from "./Ids.ts";
import { ServiceName } from "./Reference.ts";
import { Line, OptionalLine } from "./Text.ts";
import { FileStanding } from "./Vocabulary.ts";

export const FileInput = Schema.Struct({
  title: Line.check(Schema.isMaxLength(200)),
  /** Who sees it, and whether the customer is to sign it. */
  standing: FileStanding,
  /** The day until which the customer is to sign it. Only what is to be signed has one. */
  signBy: Schema.NullOr(CalendarDate),
  /** The service of the customer that it is about. */
  serviceId: Schema.NullOr(ServiceId),
});
export type FileInput = typeof FileInput.Type;

/** What a customer says of a file that they send. */
export const OwnFileInput = Schema.Struct({
  /** The file that they have signed. It counts as signed from then on. */
  answersId: Schema.NullOr(CustomerFileId),
  /** The service that it is about. A signed file is about the same as the one that was to be signed. */
  serviceId: Schema.NullOr(ServiceId),
});
export type OwnFileInput = typeof OwnFileInput.Type;

/** What the customer sees of one. */
export const OwnFileView = Schema.Struct({
  id: CustomerFileId,
  title: Schema.String,
  name: Schema.String,
  size: Schema.Int,
  service: Schema.NullOr(ServiceName),
  standing: FileStanding,
  signBy: Schema.NullOr(CalendarDate),
  /** The file that was to be signed, if the customer has sent this one for it. */
  answersId: Schema.NullOr(CustomerFileId),
  /** Whether the customer has sent it. */
  isSent: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
});
export type OwnFileView = typeof OwnFileView.Type;

/** What somebody looks for among them. */
export const OwnFileFilter = Schema.Struct({
  /** Part of a name. */
  search: Schema.optionalKey(OptionalLine),
  year: Schema.optionalKey(Year),
  standing: Schema.optionalKey(FileStanding.pick(["to_sign", "signed"])),
});
export type OwnFileFilter = typeof OwnFileFilter.Type;

export const AccountFileView = Schema.Struct({
  ...OwnFileView.fields,
  /** Who has added it. Nobody is named who has gone. */
  author: Schema.NullOr(Schema.String),
});
export type AccountFileView = typeof AccountFileView.Type;
