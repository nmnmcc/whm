/** How people come in: to sign in, to make an account, and to choose a password. */
export const entrance = {
  signIn: {
    title: "Sign in",
    email: "E-mail address",
    password: "Password",
    code: "Code from your authenticator",
    codeHint: "Six digits that change every 30 seconds.",
    forgotten: "Forgot your password?",
  },
};
export type Entrance = typeof entrance;
