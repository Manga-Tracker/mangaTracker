// For a change the server wants a recent sign-in for (lib/owner.ts
// SignInAgain): a full sign-out, then signing in again and coming back to
// this page. Full, as anyone may sign in at that prompt: this device's
// alerts are switched off with it (the owner turns them on again in
// Settings), so they never reach someone else
import { useLocation, useNavigate } from "react-router";
import { signInPath } from "../../lib/api";
import { useAuth } from "../../store/auth";

export function useSignInAgain() {
  const logOut = useAuth((s) => s.logOut);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // only on once signed out: the sign-in page would send a still-signed-in
  // owner straight back, with the same old sign-in
  return async () => {
    if (!(await logOut()))
      throw new Error("Signing out didn't work. Check your connection.");
    void navigate(signInPath(pathname + search));
  };
}
