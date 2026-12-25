import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as CustomerFiles from "../CustomerFiles.ts";
import { inquiry, operation, withAccount } from "../Operation.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { change } from "./Customers.ts";
import { download, keeping } from "./Files.ts";

export const CustomerFilesLive = HttpApiBuilder.group(Api, "customerFiles", (handlers) =>
  handlers.handleAll({
    list: ({ params }) => inquiry(CustomerFiles.list(params.id)),
    add: ({ params, payload }) =>
      keeping(
        payload,
        (input, files) => operation(withAccount(params.id)(CustomerFiles.add(input, files))),
        "accounts",
      ),
    edit: (request) => change(CustomerFiles.edit(request.params.fileId, request.payload))(request),
    download: ({ params }) => Effect.map(inquiry(CustomerFiles.download(params.id, params.fileId)), download),
    remove: (request) => change(CustomerFiles.remove(request.params.fileId))(request),
  }),
);

export const OwnFilesLive = HttpApiBuilder.group(Api, "ownFiles", (handlers) =>
  handlers.handleAll({
    list: () => readOwn(CustomerFiles.ownList),
    send: ({ payload }) => keeping(payload, (input, files) => changeOwn(CustomerFiles.send(input, files)), "accounts"),
    download: ({ params }) => Effect.map(readOwn(CustomerFiles.ownFile(params.id)), download),
  }),
);
