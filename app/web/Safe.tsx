import { Component, type ReactNode } from 'react';
import { m } from './words';

/** An error in one part of the screen does not take the rest away. The person can show the part again. */
export class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError = () => ({ failed: true });

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="view stack">
        <h2>{m.app_part_failed()}</h2>
        <p>{m.app_part_failed_help()}</p>
        <button className="go" onClick={() => this.setState({ failed: false })}>{m.app_try_again()}</button>
      </div>
    );
  }
}
