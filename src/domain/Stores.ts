/**
 * Where files lie: on the machine that runs wsctl, or in buckets of object
 * stores that speak the API of Amazon S3. The operator chooses for each kind
 * of file where it goes, and what is there already follows.
 */
import { Schema } from "effect";

import { StoreId } from "./Ids.ts";
import { Secret } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { Line, OptionalLine, WebAddress } from "./Text.ts";

/** What files are kept for. All files of a kind lie in one place, or are on their way there. */
export const FileKind = Schema.Literals([
  "attachments",
  "mails",
  "downloads",
  "pictures",
  "look",
  "accounts",
  "portraits",
]);
export type FileKind = typeof FileKind.Type;

const BucketName = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{2,254}$/u, expects("bucket")));

/** How to reach a bucket. */
const reach = {
  /** The address of the service, such as `https://s3.eu-central-1.amazonaws.com`. */
  endpoint: WebAddress,
  region: Line,
  /** Whether the bucket is named in the path of an address and not in its host, as many services other than AWS want. */
  pathStyle: Schema.Boolean,
  accessKey: Line,
};

/** Where the objects of wsctl are in a bucket. */
const place = {
  bucket: BucketName,
  /** What their names begin with, so that a bucket can hold other things beside them. */
  prefix: OptionalLine,
};

/** A bucket with everything that is needed to use it. */
export const Bucket = Schema.Struct({ ...reach, ...place, secretKey: Secret });
export type Bucket = typeof Bucket.Type;

/** What a form shows of a bucket: its secret only by being there. */
export const BucketView = Schema.Struct({ ...reach, ...place });
export type BucketView = typeof BucketView.Type;

/** A bucket for files, as staff know it. */
export const StoreInput = Schema.Struct({ name: Line, ...Bucket.fields });
export type StoreInput = typeof StoreInput.Type;

/**
 * What can be changed of a store. Its bucket and its prefix are where its files
 * lie, so they stay. A secret that is not sent stays as it is.
 */
export const StoreEdit = Schema.Struct({ name: Line, ...reach, secretKey: Schema.optionalKey(Secret) });
export type StoreEdit = typeof StoreEdit.Type;

export const StoreView = Schema.Struct({
  id: StoreId,
  name: Line,
  ...BucketView.fields,
  /** How many files lie there. */
  files: Schema.Int,
});
export type StoreView = typeof StoreView.Type;

/** Where the files of each kind go: into a store, or onto the machine itself without one. */
export const Homes = Schema.Record(FileKind, Schema.NullOr(StoreId));
export type Homes = typeof Homes.Type;

export const KindView = Schema.Struct({
  kind: FileKind,
  home: Schema.NullOr(StoreId),
  files: Schema.Int,
  /** How many of them lie elsewhere still, and are being moved. */
  elsewhere: Schema.Int,
});
export type KindView = typeof KindView.Type;

export const FilesView = Schema.Struct({ stores: Schema.Array(StoreView), kinds: Schema.Array(KindView) });
export type FilesView = typeof FilesView.Type;
