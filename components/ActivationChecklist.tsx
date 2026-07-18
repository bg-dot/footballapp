'use client'

import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { track } from '@/lib/analytics'

export type ActivationChecklistMessages = {
  title: string
  favoriteTeam: string
  logMatch: string
  shareContent: string
  dismiss: string
}

type Step = { done: boolean; label: string }

// Soft onboarding nudge for accounts created before favorite-team selection
// was a required signup step (see docs/product-review-roadmap.md P0 0.3).
// Every step is derived from existing rows — there is no persisted "step
// complete" state — so this reads correctly even for old accounts that never
// went through the current onboarding flow. Client-side and self-hiding, the
// same pattern as YourTeamSection, so pages that render it stay cacheable.
export default function ActivationChecklist({ t }: { t: ActivationChecklistMessages }) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [steps, setSteps] = useState<Step[] | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [hidden, setHidden] = useState(false)
  const markedActivated = useRef(false)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setHidden(true); return }
      const userId = session.user.id

      const { data, error } = await supabase
        .rpc('get_my_activation_state')
        .maybeSingle()
      const state = data as {
        has_favorite_team: boolean
        has_match_activity: boolean
        has_shared_content: boolean
        onboarding_dismissed_at: string | null
        activated_at: string | null
      } | null
      if (error || !state || state.onboarding_dismissed_at) {
        setHidden(true)
        return
      }

      const computedSteps: Step[] = [
        { done: state.has_favorite_team, label: t.favoriteTeam },
        { done: state.has_match_activity, label: t.logMatch },
        { done: state.has_shared_content, label: t.shareContent },
      ]
      setSteps(computedSteps)

      const allDone = computedSteps.every(step => step.done)
      if (allDone) {
        setHidden(true)
        if (!state.activated_at && !markedActivated.current) {
          markedActivated.current = true
          const { data: completed } = await supabase.rpc('complete_my_activation')
          if (completed) track('activation_completed')
        }
      }
    }
    load()
  }, [supabase, t])

  async function dismiss() {
    setDismissed(true)
    const { data: { session } } = await supabase.auth.getSession()
    if (session) {
      await supabase.from('users')
        .update({ onboarding_dismissed_at: new Date().toISOString() })
        .eq('id', session.user.id)
    }
  }

  if (hidden || dismissed || !steps) return null

  const doneCount = steps.filter(step => step.done).length
  const pct = Math.round((doneCount / steps.length) * 100)

  return (
    <div style={{
      background: '#1e1e1e',
      border: '1px solid #2e2e2e',
      borderRadius: '8px',
      padding: '16px 18px',
      marginBottom: '20px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
        <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc', margin: 0 }}>
          {t.title}
        </h2>
        <button
          onClick={dismiss}
          aria-label={t.dismiss}
          style={{ background: 'none', border: 'none', color: '#6a6460', cursor: 'pointer', fontSize: '16px', lineHeight: 1, padding: '2px 4px' }}
        >
          ×
        </button>
      </div>

      <div style={{ height: '4px', background: '#2e2e2e', borderRadius: '2px', overflow: 'hidden', marginBottom: '12px' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: '#c8782a', transition: 'width 0.2s ease' }} />
      </div>

      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {steps.map((step, i) => (
          <li key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: step.done ? '#7dc97b' : '#a09888' }}>
            <span aria-hidden="true">{step.done ? '✓' : '○'}</span>
            <span style={{ textDecoration: step.done ? 'line-through' : 'none', opacity: step.done ? 0.7 : 1 }}>
              {step.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
