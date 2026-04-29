import { useState } from "react";

export function TextInputCard() {
  const [v, setV] = useState("");
  return (
    <div className="w-card">
      <h3>Text input</h3>
      <p className="w-card-note">
        Default, focused (focus ring uses the system accent), error, disabled.
      </p>
      <div className="w-card-row">
        <div className="w-field">
          <label className="w-field-label" htmlFor="ti-default">Default</label>
          <input
            id="ti-default"
            className="w-input"
            placeholder="Type something"
            value={v}
            onChange={(e) => setV(e.target.value)}
          />
        </div>
        <div className="w-field">
          <label className="w-field-label" htmlFor="ti-error">Error</label>
          <input
            id="ti-error"
            className="w-input"
            aria-invalid="true"
            defaultValue="not-an-email"
          />
          <span className="w-field-help w-field-help--error">
            Enter a valid email
          </span>
        </div>
        <div className="w-field">
          <label className="w-field-label" htmlFor="ti-disabled">Disabled</label>
          <input
            id="ti-disabled"
            className="w-input"
            disabled
            defaultValue="Read only"
          />
        </div>
      </div>
    </div>
  );
}

export function TextareaCard() {
  return (
    <div className="w-card">
      <h3>Textarea</h3>
      <p className="w-card-note">Multi-line input, resizable.</p>
      <div className="w-field">
        <label className="w-field-label" htmlFor="ta">Description</label>
        <textarea
          id="ta"
          className="w-textarea"
          placeholder="Tell us what you think…"
          rows={4}
        />
      </div>
    </div>
  );
}

export function NumberInputCard() {
  const [n, setN] = useState(7);
  return (
    <div className="w-card">
      <h3>Number input (stepper)</h3>
      <p className="w-card-note">
        Increment / decrement controls; keyboard arrows also work via the native
        input.
      </p>
      <div className="w-card-row">
        <div className="w-stepper">
          <button onClick={() => setN((x) => x - 1)} aria-label="Decrement">−</button>
          <input
            type="number"
            value={n}
            onChange={(e) => setN(parseInt(e.target.value, 10) || 0)}
            aria-label="Quantity"
          />
          <button onClick={() => setN((x) => x + 1)} aria-label="Increment">＋</button>
        </div>
      </div>
    </div>
  );
}

export function SearchInputCard() {
  const [q, setQ] = useState("");
  return (
    <div className="w-card">
      <h3>Search input</h3>
      <p className="w-card-note">Leading icon, optional clear action.</p>
      <div className="w-field">
        <span className="w-input-affix">
          <span className="w-input-affix-icon" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
              <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.4" />
              <line x1="9.5" y1="9.5" x2="13" y2="13" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search settings…"
            aria-label="Search"
          />
          {q && (
            <button
              className="w-input-affix-action"
              aria-label="Clear"
              onClick={() => setQ("")}
            >
              ✕
            </button>
          )}
        </span>
      </div>
    </div>
  );
}

export function PasswordInputCard() {
  const [shown, setShown] = useState(false);
  return (
    <div className="w-card">
      <h3>Password input</h3>
      <p className="w-card-note">Visibility toggle.</p>
      <div className="w-field">
        <label className="w-field-label" htmlFor="pw">Password</label>
        <span className="w-input-affix">
          <input
            id="pw"
            type={shown ? "text" : "password"}
            defaultValue="hunter2"
          />
          <button
            className="w-input-affix-action"
            aria-label={shown ? "Hide" : "Show"}
            onClick={() => setShown(!shown)}
          >
            {shown ? "🙈" : "👁"}
          </button>
        </span>
      </div>
    </div>
  );
}
