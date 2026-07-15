'use client'

import { Component, type ReactNode } from 'react'

// Suspense only covers the loading state — if a section's data fetch throws,
// nothing here catches it and the whole page (including sections above and
// below) unmounts. This isolates that failure to just the one section.
// Renders nothing on error rather than an error message: these are
// supplementary homepage sections, not content the user came for.
export default class SectionErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    console.error('Homepage section failed to render:', error)
  }

  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}
