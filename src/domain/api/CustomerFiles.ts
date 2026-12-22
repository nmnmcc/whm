/** Files that staff keep with an account, and those of them that its customer sees. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountFileView, FileInput, OwnFileView } from "../CustomerFiles.ts";
import { NotFound, Refused } from "../Errors.ts";
import { CustomerFileId, CustomerId } from "../Ids.ts";
import { AreaOfCustomer, AreaOfStaff, CustomerAccess, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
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
    /** Changes what a file is called, and whether the customer sees it. */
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

/** The files that staff share with an account. They belong to its details. */
export class OwnFilesApi extends HttpApiGroup.make("ownFiles")
  .add(
    /** The files that staff share with the customer. */
    HttpApiEndpoint.get("list", "/files", { success: Schema.Array(OwnFileView), error }),
    /** A file that staff share with the customer. */
    HttpApiEndpoint.get("download", "/files/:id", { params: { id: CustomerFileId }, success: Download, error }),
  )
  .annotate(AreaOfCustomer, "profile")
  .middleware(CustomerAccess) {}
