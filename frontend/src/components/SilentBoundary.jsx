import ErrorBoundary from './ErrorBoundary'

/** Renders nothing instead of the error screen: for decorative pieces like WebGL backgrounds */
export default class SilentBoundary extends ErrorBoundary {
  render() {
    return this.state.error ? null : this.props.children
  }
}
