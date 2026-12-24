import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry } from "../Operation.ts";
import * as Packages from "../Packages.ts";
import * as PanelPackages from "../PanelPackages.ts";
import { explained } from "./Elsewhere.ts";

export const PackagesLive = HttpApiBuilder.group(Api, "packages", (handlers) =>
  handlers.handleAll({
    packages: ({ params }) => explained(Packages.view(params.id)),
    packageServers: () => inquiry(PanelPackages.all),
    readPackages: ({ payload }) => explained(Packages.readAgain(payload.panel)),
    importPackages: ({ params, payload }) => explained(Packages.take(params.id, payload)),
  }),
);
