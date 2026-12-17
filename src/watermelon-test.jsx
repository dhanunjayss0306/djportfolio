import React from 'react'
import { createRoot } from 'react-dom/client'
import { Marquee } from '@/components/ui/marquee'
import './watermelon-test.css'

const skills = [
  'Python',
  'Java',
  'React',
  'Next.js',
  'TypeScript',
  'FastAPI',
  'Supabase',
  'PostgreSQL',
  'AI Agents',
  'Tailwind CSS',
]

function SkillChip({ label }) {
  return (
    <span className="mx-2 inline-flex items-center rounded-lg border border-neutral-200 bg-white px-5 py-2.5 text-base font-medium text-[#1d1d1f]">
      <span className="mr-2.5 h-2 w-2 rounded-full bg-[#0071e3]" />
      {label}
    </span>
  )
}

function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold tracking-wide text-[#0071e3] uppercase">
        Watermelon UI test
      </p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#1d1d1f]">
        Skills marquee, restyled to the design law
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-neutral-600">
        One animated component from Watermelon UI, installed from its shadcn
        registry into this portfolio, then restyled: white, ink, blue, Inter.
        Hover to pause.
      </p>

      <div className="relative mt-12 overflow-hidden rounded-2xl border border-neutral-200 bg-white py-6">
        <Marquee pauseOnHover speed="normal" className="[--gap:0.5rem]">
          {skills.map((s) => (
            <SkillChip key={s} label={s} />
          ))}
        </Marquee>
      </div>

      <p className="mt-8 text-sm text-neutral-500">
        Test page only. The live portfolio homepage is untouched on this
        branch.
      </p>
    </main>
  )
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
