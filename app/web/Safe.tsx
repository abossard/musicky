import { Component, type ReactNode } from 'react';

/** An error in one part of the screen does not take the rest away. The person can show the part again. */
export class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError = () => ({ failed: true });

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="view stack">
        <h2>Musicky cannot show this part</h2>
        <p>Your work is saved. Show it again. If that does not help, reload the page.</p>
        <button className="go" onClick={() => this.setState({ failed: false })}>Show it again</button>
      </div>
    );
  }
}
