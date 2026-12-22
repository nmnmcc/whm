/**
 * Why another system did not do what it was asked to. A module fails with a
 * `ModuleError` and nothing else; what it does not catch is a defect, as in
 * the code of wsctl.
 *
 * @since 0.1.0
 */
export { isRefusal, ModuleError, refused, unreachable, unsupported } from "#server/modules/ModuleError";
