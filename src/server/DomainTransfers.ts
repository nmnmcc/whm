/**
 * What the owner of a domain does for its transfer. Its registry may want a code
 * that only its present registrar gives. An order need not wait for that:
 * whoever placed it can say the code later, and another one after the transfer
 * came to nothing.
 */
import { Effect, Predicate, type Redacted } from "effect";

import type { DomainId } from "#domain/Ids";

import * as Domains from "./Domains.ts";
import { registrar } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, auditAccount } from "./Operation.ts";
import { inState } from "./Registrars.ts";
import { Vault } from "./security/Vault.ts";

/** Each try asks the registrar, and some of them charge for it. */
const tries: Limits.Limit = { limit: 20, window: "1 day" };

/**
 * Takes the code for the transfer of a domain, and has it begin if it waited for that. Without a code it begins again
 * where the registry wants none.
 */
export const begin = Effect.fn("DomainTransfers.begin")(function* (id: DomainId, code: Redacted.Redacted | null) {
  const { customer } = yield* Account;
  const vault = yield* Vault;
  yield* Limits.allow(["transfer code", customer.id], tries);
  const domain = yield* Domains.domainOf(id);
  yield* inState("transfer")(domain);
  // The registrar was asked and has not answered yet.
  if (Predicate.isNotNull(domain.orderedFrom)) return yield* refuse("domain_not_in_state");
  const authCode = Predicate.isNull(code) ? null : yield* vault.seal("authCode", code);
  if (Domains.lacksCode({ ...domain, authCode, tld: yield* Domains.termsOf(domain) }))
    return yield* refuse("auth_code_required");
  yield* Domains.update(id, { authCode, transferFailure: null });
  yield* auditAccount({ _tag: "TransferPrepared", ...Domains.reference(domain) });
  return Domains.isTransferDue(domain) ? yield* registrar(id, "transfer") : undefined;
});
