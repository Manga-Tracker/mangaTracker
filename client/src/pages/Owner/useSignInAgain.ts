// For a change the server wants a recent sign-in for (lib/owner.ts
// SignInAgain): the session ends, then they sign in again and come back to
// this page. Only the session: this device's alerts and kept shelf stay, as
// it's the same person signing straight back in
import { useLocation, useNavigate } from "react-router";
import { apiFetch, signInPath } from "../../lib/api";
import { useAuth } from "../../store/auth";
import { useOwnerMe } from "../../store/ownerWaiting";

export function useSignInAgain() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    useAuth.setState({ isSignedIn: false });
    useOwnerMe.setState({ me: null, problem: null });
    void navigate(signInPath(pathname + search));
  };
}
