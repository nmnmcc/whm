/** What comes next in a sign-in that is under way, and what a page about it is called meanwhile. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { BegunSignIn } from "#domain/Credentials";
import type { CodePurpose } from "#domain/Vocabulary";

import { AddressStep, CodeStep } from "./CodeStep.ts";
import { NewPassword } from "./NewPassword.ts";
import { SecondStep } from "./SecondStep.ts";

/** A code that was sent for something else does not count here, nor does an address that has no account yet. */
export const isOther = (begun: BegunSignIn, purpose: CodePurpose): boolean =>
  begun._tag === "Nothing" || begun._tag === "NewAccount" || (begun._tag === "Code" && begun.purpose !== purpose);

/** What a page is called that shows it. */
export const titleOf = ({ messages }: Pick<Wording, "messages">, begun: BegunSignIn, purpose: CodePurpose): string => {
  const { choose, second, signIn } = messages.entrance;
  const asking = { sign_in: signIn.mailCode, password: signIn.reset, account: signIn.register }[purpose];
  return isOther(begun, purpose)
    ? asking
    : BegunSignIn.match(begun, {
        Nothing: () => asking,
        NewAccount: () => asking,
        Code: () => (purpose === "account" ? asking : signIn.mailCode),
        SecondStep: () => second.title,
        NewPassword: () => choose.title,
      });
};

interface Way<M> {
  /** What they want with the code. */
  readonly purpose: CodePurpose;
  /** The address that they are likely to have, if anything says so. */
  readonly email: string;
  /** Where the way back leads if there is one. */
  readonly back: string | null;
  /** Where somebody finds help who has lost what they show besides. */
  readonly lost: string;
  /** Whose pages these are. */
  readonly company: string;
  /** They are known from now on, which only a page learns that is loaded anew. */
  readonly entered: M;
}

/** Customers go on with a code from a mail, whether they sign in with it, choose a new password, or become customers. */
export const Steps = <M>(
  h: Html.H<M>,
  begun: BegunSignIn,
  { back, company, email, entered, lost, purpose }: Way<M>,
) => {
  const asking = () => AddressStep(h, { props: { purpose, email, back } });
  return isOther(begun, purpose)
    ? asking()
    : BegunSignIn.match(begun, {
        Nothing: asking,
        NewAccount: asking,
        Code: (sent) => CodeStep(h, { props: { sent, back }, onEmit: { Entered: () => entered } }),
        SecondStep: (asked) =>
          SecondStep(h, { props: { realm: "customer", asked, back, lost }, onEmit: { Entered: () => entered } }),
        NewPassword: (choice) =>
          NewPassword(h, {
            props: { choice, token: null, back, company },
            onEmit: { Chosen: ({ answer }) => (answer._tag === "Entered" ? entered : undefined) },
          }),
      });
};
