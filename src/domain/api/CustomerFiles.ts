/** Files that staff keep with an account, and those that its customer sees and sends. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountFileView, FileInput, OwnFileInput, OwnFileView } from "../CustomerFiles.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { CustomerFileId, CustomerId } from "../Ids.ts";
import {
  AreaOfCustomer,
  AreaOfStaff,
  CustomerAccess,
  NeedsOfCustomer,
  NeedsOfStaff,
  StaffAccess,
  StaffIdentity,
} from "./Access.ts";
import { Download, FilesFor, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: CustomerId };
const file = { ...params, fileId: CustomerFileId };

export class CustomerFilesApi extends HttpApiGroup.make("customerFiles")
  .add(
    /** The files that staff keep with a customer. */
    HttpApiEndpoint.get("list", "/customers/:id/files", { params, success: Schema.Array(AccountFileView), error }),
    /** Takes one file. */
    HttpApiEndpoint.post("add", "/customers/:id/files", {
      params,
      payload: withFiles(FileInput),
      success: CustomerFileId,
      error,
    })
      .annotate(NeedsOfStaff, "customers.change")
      .annotate(FilesFor, "downloads")
      .middleware(UploadLimit),
    /** Changes what a file is called and is about, whether the customer sees it, and whether they are to sign it. */
    HttpApiEndpoint.put("edit", "/customers/:id/files/:fileId", { params: file, payload: FileInput, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** A file that is kept with a customer. */
    HttpApiEndpoint.get("download", "/customers/:id/files/:fileId", { params: file, success: Download, error }),
    // Removing a file changes the account. It does not delete it.
    /** Deletes a file. */
    HttpApiEndpoint.delete("remove", "/customers/:id/files/:fileId", { params: file, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** The files that staff share with an account, and that its people send. Whoever reads its mails sees them. */
export class OwnFilesApi extends HttpApiGroup.make("ownFiles")
  .add(
    /** The files of the account that the customer sees, the newest first. */
    HttpApiEndpoint.get("list", "/files", { success: Schema.Array(OwnFileView), error }),
    /**
     * Sends a file to staff, of a type and a size that they accept in messages. With the ID of a file that is to be
     * signed, it is that one with the signature.
     */
    HttpApiEndpoint.post("send", "/files", {
      payload: withFiles(OwnFileInput),
      success: CustomerFileId,
      error: [...error, TooMany],
    })
      .annotate(NeedsOfCustomer, "mails")
      .middleware(UploadLimit),
    /** One of these files. */
    HttpApiEndpoint.get("download", "/files/:id", { params: { id: CustomerFileId }, success: Download, error }),
  )
  .annotate(AreaOfCustomer, "mails")
  .middleware(CustomerAccess) {}
