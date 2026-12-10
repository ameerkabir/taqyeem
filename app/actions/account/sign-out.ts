import { createAction } from "remix/router";
import { redirect } from "remix/response/redirect";
import { AUTH_SESSION_KEY } from "../../middleware/account.ts";
import { routes } from "../../routes.ts";

export const signOutAction = createAction(routes.signOut, {
  handler(context) {
    // Board memberships stay with this browser, as they did before signing in.
    context.session.unset(AUTH_SESSION_KEY);
    context.session.regenerateId(true);
    return redirect(routes.myBoards.href(), 303);
  },
});
