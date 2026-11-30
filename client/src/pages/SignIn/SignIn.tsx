import { useEffect, useRef, useState, type FormEvent } from "react";
import { authStyles as styles } from "../../styles/auth";
import { Navigate, NavLink, useNavigate, useSearchParams } from "react-router";
import PasswordInput from "../../components/passwordInput/PasswordInput";
import AuthArt from "../../components/authArt/AuthArt";
import { apiFetch, afterSignIn, errorMessages } from "../../lib/api";
import { usePrivatePage } from "../../lib/seo";
import { useAuth } from "../../store/auth";
import { isMobile } from "react-device-detect";
import { hasBottomBar } from "../../lib/bottomBar";
import { orOffline } from "../../lib/offline";
import SignInWith from "../../components/googleButton/SignInWith";

export default function SignInPage() {
  usePrivatePage("Sign in");
  const navigater = useNavigate();
  const [params] = useSearchParams();
  const userNameRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const signedIn = useAuth((s) => s.signedIn);
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleFormSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    const username = (userNameRef.current?.value ?? "").trim();
    const password = passRef.current?.value ?? "";

    if (!username || !password) {
      setError("Enter your username or email, and your password.");
      return;
    }

    setLoading(true);
    try {
      const result = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { username: username, password: password },
      });

      if (result.status === 200) {
        signedIn();
        navigater(afterSignIn(params), { viewTransition: true });
      } else if (result.status === 400) {
        setError((await errorMessages(result))[0] ?? "Check your details.");
      } else if (result.status === 401) {
        setError("Incorrect username or password. Try again.");
      } else {
        // never let an outage look like a lost account
        setError(
          "We couldn't reach your shelf. Your account is fine, try again in a minute.",
        );
      }
    } catch {
      setError(orOffline("Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  // back from Apple's page, signed in by the server (?apple=done): what any
  // sign-in does here (store/auth.ts signedIn: another account's kept
  // shelf and import go), then on to where they were going
  const appleDone = params.get("apple") === "done";
  useEffect(() => {
    if (!appleDone) return;
    // the server says whether Apple's sign-in took, not the address: a
    // link to ?apple=done alone signs nobody in, nor clears their import
    const onward = () =>
      navigater(afterSignIn(params), { replace: true, viewTransition: true });
    void apiFetch("/api/auth/me")
      .then((res) => {
        if (res.ok) {
          signedIn();
          onward();
        } else if (res.status === 401) navigater("/signin", { replace: true });
        // a server hiccup says nothing either way: asked again as at
        // start-up (only a 401 is signed out), and on they go
        else void useAuth.getState().check().then(onward);
      })
      .catch(() => void useAuth.getState().check().then(onward));
    // once, on arriving; the address decides
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appleDone]);
  if (appleDone) return null;

  // already signed in: on to where signing in would take them
  if (isSignedIn && !loading)
    return <Navigate to={afterSignIn(params)} replace />;

  return (
    <div className={styles.container}>
      <div className={`${styles.spread} fade-in`}>
        <AuthArt
          sfx="Welcome back!"
          chapter="374"
          line="Your shelf is right where you left it."
        />

        <div className={styles.card}>
          <h1 className={styles.title}>Sign in</h1>

          <SignInWith onError={setError} onBusy={setLoading} />

          <form
            onSubmit={handleFormSubmit}
            className={styles.fields}
            noValidate
          >
            <div className={styles.field}>
              <label htmlFor="username">Username or email</label>
              <input
                className={styles.input}
                id="username"
                ref={userNameRef}
                type="text"
                placeholder="yourusername"
                name="username"
                autoComplete="username"
                autoFocus={!isMobile && !hasBottomBar()}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="password">Password</label>
              <PasswordInput
                id="password"
                ref={passRef}
                placeholder="Your password"
                name="password"
                autoComplete="current-password"
              />
              <NavLink
                to="/forgot-password"
                viewTransition
                className={styles.forgot}
              >
                Forgot password?
              </NavLink>
            </div>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className={`btn btn-primary btn-lg btn-block ${styles.submit}`}
              disabled={loading}
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className={styles.switchRow}>
            Don't have an account?{" "}
            <NavLink to={`/signup?${params}`} viewTransition>
              Sign up
            </NavLink>
          </p>
        </div>
      </div>
    </div>
  );
}
