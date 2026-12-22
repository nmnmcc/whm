/**
 * What is done with a domain at its registrar. Customers find it below `/api`
 * and staff below `/api/staff`, and the pages of both have the same forms for
 * it. So their addresses are not part of this one.
 */
import { HttpApi, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";

import { CustomerAccess, SameOrigin } from "./Access.ts";
import { registrarViews, registrarWork, release, remove, setAutoRenew, setContacts } from "./Registrar.ts";

const RegistrarApi = HttpApiGroup.make("registrar")
  .add(...registrarViews, ...registrarWork, setContacts, release, remove, setAutoRenew)
  // It refuses as the one for staff does.
  .middleware(CustomerAccess);

export class RegistrarSide extends HttpApi.make("registrar")
  .add(RegistrarApi)
  .middleware(SameOrigin)
  .middleware(HttpApiMiddleware.ProblemDetails) {}
