/** Whether the account gets mails about one issue. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { NetworkIssueId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class IsIssueFollowed extends UiHttpApi.QueryService<IsIssueFollowed>()("customer/IsIssueFollowed", {
  ...queries,
  group: "following",
  endpoint: "ofIssue",
}) {}
class FollowNetworkIssue extends UiHttpApi.CommandService<FollowNetworkIssue>()("customer/FollowNetworkIssue", {
  ...commands,
  group: "following",
  endpoint: "followIssue",
}) {}

const FollowButton = Action.make(
  "FollowIssueButton",
  Schema.Struct({ id: NetworkIssueId, isFollowed: Schema.Boolean }),
  {
    command: FollowNetworkIssue,
    args: ({ id, isFollowed }) => ({ params: { id }, payload: { isFollowed } }),
  },
);

export const FollowIssue = Html.component({
  name: "FollowIssue",
  props: Schema.Struct({ id: NetworkIssueId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
  queries: { following: { query: IsIssueFollowed, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { follow: own } = h.reads.texts.content.status;
      const { following } = h.queries;
      const isFollowed = AsyncResult.isSuccess(following) && following.value.isFollowed;
      return h.div.children(
        AsyncResult.isSuccess(following) &&
          FollowButton(h, {
            props: {
              subject: { id: h.props.id, isFollowed: !isFollowed },
              icon: "bell",
              label: isFollowed ? own.unsubscribe : own.subscribe,
            },
          }),
      );
    },
  })
  .pipe(Component.provide([IsIssueFollowed.layer, FollowNetworkIssue.layer]));
