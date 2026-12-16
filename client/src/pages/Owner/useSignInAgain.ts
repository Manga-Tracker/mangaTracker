// For a change the server wants a recent sign-in for (lib/owner.ts
// SignInAgain): signs out, then signs in again and comes back to this page
import { useLocation, useNavigate } from "react-router";
import { signInPath } from "../../lib/api";
import { useAuth } from "../../store/auth";

export function useSignInAgain() {
  const logOut = useAuth((s) => s.logOut);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return async () => {
    await logOut();
    void navigate(signInPath(pathname + search));
  };
}
