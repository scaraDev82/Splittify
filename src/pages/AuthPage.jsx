import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { Field, InlineMessage } from "../components/Forms";

const initialForm = {
  fullName: "",
  email: "",
  password: "",
};

export function AuthPage() {
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const from = location.state?.from ?? "/dashboard";

  function updateField(event) {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      if (mode === "signup") {
        const result = await signUp(form);
        if (result.session) {
          navigate(from, { replace: true });
          return;
        }
        setSuccess("Account created. Check your email if confirmation is enabled.");
      } else {
        await signIn(form);
        navigate(from, { replace: true });
      }
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fullscreen-state auth-screen">
      <div className="auth-shell">
        <div className="auth-intro">
          <p className="eyebrow">Splittify</p>
          <h1>Track group spending without chasing messages.</h1>
          <p>
            Create groups, invite friends by email, add expenses, and see balances
            update automatically.
          </p>
        </div>

        <div className="card auth-card">
          <div className="segmented-control">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => setMode("login")}
            >
              Log in
            </button>
            <button
              type="button"
              className={mode === "signup" ? "active" : ""}
              onClick={() => setMode("signup")}
            >
              Create account
            </button>
          </div>

          <form className="stack" onSubmit={handleSubmit}>
            {mode === "signup" ? (
              <Field label="Full name" htmlFor="fullName">
                <input
                  id="fullName"
                  name="fullName"
                  value={form.fullName}
                  onChange={updateField}
                  placeholder="Alex Rivera"
                  required
                />
              </Field>
            ) : null}

            <Field label="Email" htmlFor="email">
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={updateField}
                placeholder="you@example.com"
                required
              />
            </Field>

            <Field label="Password" htmlFor="password" hint="Use 6 characters or more.">
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={form.password}
                onChange={updateField}
                required
              />
            </Field>

            <InlineMessage tone="error">{error}</InlineMessage>
            <InlineMessage tone="success">{success}</InlineMessage>

            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting
                ? "Working..."
                : mode === "signup"
                  ? "Create account"
                  : "Log in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
