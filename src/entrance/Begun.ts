/**
 * What a browser has begun to sign in with, as the server knows it: a code
 * that was sent, a second step that is missing, or a new password that is to
 * be chosen. Each command changes that, and the page shows what comes next.
 */
import { Query, UiHttpApi } from "effect/ui";

import { shared } from "#components/SharedClient";

const group = "entrance";
const UnderWay = Query.Tag("underWay");
const step = { ...shared, group, invalidates: () => [UnderWay] } as const;

export class GetBegun extends UiHttpApi.QueryService<GetBegun>()("entrance/GetBegun", {
  ...shared,
  group,
  endpoint: "begun",
  tags: [UnderWay],
  staleTime: "10 seconds",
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

export class ChoosePassword extends UiHttpApi.CommandService<ChoosePassword>()("entrance/ChoosePassword", {
  ...step,
  endpoint: "resetPassword",
}) {}

/** Has somebody begin with another address. */
export class StartAnew extends UiHttpApi.CommandService<StartAnew>()("entrance/StartAnew", {
  ...step,
  endpoint: "forget",
}) {}
