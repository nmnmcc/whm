/** Copies of everything, made once a day. They hold all that wsctl keeps, so only who may do everything gets to them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { BackupPlan, BackupRun, BackupView, CopyName, CopyView, Target } from "../Backups.ts";
import { NotFound, Refused } from "../Errors.ts";
import { BackupRunId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];

export class BackupsApi extends HttpApiGroup.make("backups")
  .add(
    /**
     * Where the backups go, how many days they are kept, the key with which wsctl signs in to an SFTP server, and when the
     * last one was made and the next one will be.
     */
    HttpApiEndpoint.get("backups", "/backups", { success: BackupView, error }),
    /** A place for the copies is only saved once wsctl has written, read, listed and removed a file there. */
    HttpApiEndpoint.put("planBackups", "/backups", { payload: BackupPlan, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Writes, reads, lists and removes a file in a place, without saving that backups go there. */
    HttpApiEndpoint.post("tryBackupPlace", "/backups/trial", { payload: Target, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Makes a new key with which wsctl signs in to an SFTP server, and answers the line that the server has to know. */
    HttpApiEndpoint.post("makeBackupKey", "/backups/key", { success: Schema.String, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /**
     * How the backups were made, the latest first: each step with how long it took, and what stood against it where none
     * came of it. It is kept for as long as the backups are.
     */
    HttpApiEndpoint.get("backupRuns", "/backups/runs", {
      query: { before: Schema.optionalKey(BackupRunId) },
      success: Page(BackupRun),
      error,
    }),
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
