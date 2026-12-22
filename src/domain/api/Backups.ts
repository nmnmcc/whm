/** Copies of everything, made once a day. They hold all that wsctl keeps, so only who may do everything gets to them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { BackupPlan, BackupView, CopyName, CopyView } from "../Backups.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];

export class BackupsApi extends HttpApiGroup.make("backups")
  .add(
    /** Where the backups go, how many days they are kept, and the key with which wsctl signs in to an SFTP server. */
    HttpApiEndpoint.get("backups", "/backups", { success: BackupView, error }),
    /** A place for the copies is only saved once wsctl has written, read, listed and removed a file there. */
    HttpApiEndpoint.put("planBackups", "/backups", { payload: BackupPlan, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Makes a new key with which wsctl signs in to an SFTP server, and answers the line that the server has to know. */
    HttpApiEndpoint.post("makeBackupKey", "/backups/key", { success: Schema.String, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** The copies that lie where they go, the newest first. */
    HttpApiEndpoint.get("copies", "/backups/copies", { success: Schema.Array(CopyView), error }),
    /** Has a copy made now, besides the one of each day. */
    HttpApiEndpoint.post("makeCopy", "/backups/copies", { error }).annotate(NeedsOfStaff, "all"),
    /** A copy as a tar archive. Each download is in the activity log. */
    HttpApiEndpoint.get("copy", "/backups/copies/:name", {
      params: { name: CopyName },
      success: HttpApiSchema.StreamUint8Array({ contentType: "application/x-tar" }),
      error,
    }).middleware(Confirmed),
  )
  .annotate(AreaOfStaff, "all")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
