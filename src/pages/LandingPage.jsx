import { Link } from "react-router-dom";

export function LandingPage() {
  return (
    <div className="landing-page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Shared expenses without the spreadsheet.</p>
          <h1>Split trip costs, settle fast, and keep everyone on the same page.</h1>
          <p className="hero-text">
            Splittify keeps group costs organized by trip, house, or event. Track
            who paid, split each expense across the right people, and see exactly who
            owes whom.
          </p>
          <div className="hero-actions">
            <Link className="primary-button" to="/auth">
              Start using Splittify
            </Link>
          </div>
        </div>
        <div className="hero-panel card">
          <div className="sample-stat">
            <span className="sample-label">Cabin Weekend</span>
            <strong>$412.60 tracked</strong>
          </div>
          <div className="sample-list">
            <div>
              <span>Groceries</span>
              <strong>$128.40</strong>
            </div>
            <div>
              <span>Fuel</span>
              <strong>$64.20</strong>
            </div>
            <div>
              <span>Dinner</span>
              <strong>$220.00</strong>
            </div>
          </div>
          <div className="sample-balance">
            <p>Mia owes Jordan</p>
            <strong>$48.55</strong>
          </div>
        </div>
      </section>
    </div>
  );
}
