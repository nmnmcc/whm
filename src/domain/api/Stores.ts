/** Where files lie: buckets of object stores, and which kind of file goes where. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { StoreId } from "../Ids.ts";
import { FilesView, Homes, StoreEdit, StoreInput } from "../Stores.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const store = { id: StoreId };

export class StoresApi extends HttpApiGroup.make("stores")
  .add(
    /** The buckets, and for each kind of file where it goes and how many of its files lie elsewhere still. */
    HttpApiEndpoint.get("files", "/files", { success: FilesView, error }),
    /**
     * A bucket is only saved once wsctl has written, read, listed and removed a file there. Whoever says where files go
     * gets all of them, so that needs a role that may do everything.
     */
    HttpApiEndpoint.post("addStore", "/stores", { payload: StoreInput, success: StoreId, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Changes a bucket. A secret that is left out stays. */
    HttpApiEndpoint.put("editStore", "/stores/:id", { params: store, payload: StoreEdit, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Only a bucket in which no file lies, and into which none goes, can be removed. */
    HttpApiEndpoint.delete("removeStore", "/stores/:id", { params: store, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** Says where new files of each kind go. Those that are there already follow, in the background. */
    HttpApiEndpoint.put("saveHomes", "/files/homes", { payload: Homes, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Has files that lie elsewhere still moved again, as after a move that failed. */
    HttpApiEndpoint.post("moveFiles", "/files/moves", { error }).annotate(NeedsOfStaff, "settings.change"),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
