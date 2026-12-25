/**
 * What a browser has begun to sign in with, as the server knows it: a code
 * that was sent, a second step that is missing, or a new password that is to
 * be chosen. Each command changes that, and the page shows what comes next.
 */
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";

import { changing, known } from "#components/Everything";
import { shared } from "#components/SharedClient";

const group = "entrance";
const step = { ...shared, ...changing, group } as const;

export class GetBegun extends UiHttpApi.QueryService<GetBegun>()("entrance/GetBegun", {
  ...shared,
  ...known,
  group,
  endpoint: "begun",
}) {}

export class EnterPassword extends UiHttpApi.CommandService<EnterPassword>()("entrance/EnterPassword", {
  ...step,
  endpoint: "signIn",
}) {}

export class RequestCode extends UiHttpApi.CommandService<RequestCode>()("entrance/RequestCode", {
  ...step,
  endpoint: "requestCode",
}) {}

export class EnterCode extends UiHttpApi.CommandService<EnterCode>()("entrance/EnterCode", {
  ...step,
  endpoint: "enterCode",
}) {}

export class ShowSecondStep extends UiHttpApi.CommandService<ShowSecondStep>()("entrance/ShowSecondStep", {
  ...step,
  endpoint: "showSecondStep",
}) {}

/** Looks again and again, while the browser waits for somebody to let it in. */
export class GetRecovery extends UiHttpApi.QueryService<GetRecovery>()("entrance/GetRecovery", {
  ...shared,
  ...known,
  group,
  endpoint: "recovery",
  staleTime: "0 seconds",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value?.waiting?.isLetIn === false ? "3 seconds" : undefined,
}) {}

export class AskToBeLetIn extends UiHttpApi.CommandService<AskToBeLetIn>()("entrance/AskToBeLetIn", {
  ...step,
  endpoint: "askToBeLetIn",
}) {}

export class EnterLetIn extends UiHttpApi.CommandService<EnterLetIn>()("entrance/EnterLetIn", {
  ...step,
  endpoint: "enterLetIn",
}) {}

export class ChoosePassword extends UiHttpApi.CommandService<ChoosePassword>()("entrance/ChoosePassword", {
  ...step,
  endpoint: "resetPassword",
}) {}

/** Has somebody begin with another address. */
export class StartAnew extends UiHttpApi.CommandService<StartAnew>()("entrance/StartAnew", {
  ...step,
  endpoint: "forget",
}) {}
