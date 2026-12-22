/**
 * Whether what somebody shows is a secret that is known, such as the
 * signature of a notification. That takes as long for a guess that is nearly
 * right as for any other, so that nobody learns from the time how much of it
 * was right. Secrets are never compared in another way.
 *
 * **Example** (A provider that signs its notifications)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { NodeCrypto } from "@effect/platform-node"
 * import { Sameness } from "@nmnmcc/wsctl/plugin"
 * import { Effect, Redacted } from "effect"
 *
 * const signature = "5031fe3d989c6d1537a013fa6e739da23463fdaec3b70137d828e36ace221bd0"
 * const checked = Effect.all([
 *   Sameness.isSigned(Redacted.make("key"), "data", [signature]),
 *   Sameness.isSigned(Redacted.make("another key"), "data", [signature])
 * ]).pipe(Effect.provide(NodeCrypto.layer))
 *
 * Effect.runPromise(checked).then((answers) => deepStrictEqual(answers, [true, false]))
 * ```
 *
 * @since 0.1.0
 */
export { isSame, isSigned } from "#server/security/Sameness";
