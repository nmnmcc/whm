/**
 * What all calls of the API have in common, whatever they are about: how they
 * answer a request that is wrong by itself, and how they say that wsctl has
 * failed. Such answers are problems as RFC 9457 has them, and those in which
 * wsctl says why it did not do something have a `_tag` instead.
 */
import { HttpApiError, HttpApiMiddleware } from "effect/http-api";

/** The status says all that there is to know of what kind of problem it is. */
const type = "about:blank";

/** No call has this address. */
export class NoSuchCall extends HttpApiError.Problem<NoSuchCall>()("NoSuchCall", {
  type,
  status: 404,
  title: "Not Found",
}) {}

/** There are calls with this address, but none with this method. */
export class WrongMethod extends HttpApiError.Problem<WrongMethod>()("WrongMethod", {
  type,
  status: 405,
  title: "Method Not Allowed",
}) {}

/** More was sent than is read. */
export class TooLarge extends HttpApiError.Problem<TooLarge>()("TooLarge", {
  type,
  status: 413,
  title: "Content Too Large",
}) {}

/** What was sent is not written in a way that the call reads. */
export class WrongMediaType extends HttpApiError.Problem<WrongMediaType>()("WrongMediaType", {
  type,
  status: 415,
  title: "Unsupported Media Type",
}) {}

/** Stands around every call. */
export class Protocol extends HttpApiMiddleware.Service<Protocol>()("wsctl/api/Protocol", {
  error: [HttpApiError.BadRequestProblem, TooLarge, WrongMediaType, HttpApiError.InternalServerErrorProblem],
}) {}
