export function Field({ label, htmlFor, hint, children }) {
  return (
    <label className="field" htmlFor={htmlFor}>
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function InlineMessage({ tone = "info", children }) {
  if (!children) {
    return null;
  }
  return <div className={`inline-message ${tone}`}>{children}</div>;
}
