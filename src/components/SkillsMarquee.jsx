import { Marquee } from '@/components/ui/marquee'
import pythonLogo from '../assets/logos/python.svg'
import javaLogo from '../assets/logos/java.svg'
import htmlLogo from '../assets/logos/html.svg'
import cssLogo from '../assets/logos/css.svg'
import jsLogo from '../assets/logos/js.svg'
import reactLogo from '../assets/logos/react.svg'
import nextjsLogo from '../assets/logos/nextjs.svg'
import tsLogo from '../assets/logos/ts.svg'
import fastapiLogo from '../assets/logos/fastapi.svg'
import supabaseLogo from '../assets/logos/supabase.svg'
import postgresLogo from '../assets/logos/postgres.svg'
import tailwindLogo from '../assets/logos/tailwind.svg'
import gitLogo from '../assets/logos/git.svg'
import githubLogo from '../assets/logos/github.svg'
import vscodeLogo from '../assets/logos/vscode.svg'

const tools = [
  ['Python', pythonLogo],
  ['Java', javaLogo],
  ['HTML', htmlLogo],
  ['CSS', cssLogo],
  ['JavaScript', jsLogo],
  ['React', reactLogo],
  ['Next.js', nextjsLogo],
  ['TypeScript', tsLogo],
  ['FastAPI', fastapiLogo],
  ['Supabase', supabaseLogo],
  ['PostgreSQL', postgresLogo],
  ['Tailwind CSS', tailwindLogo],
  ['Git', gitLogo],
  ['GitHub', githubLogo],
  ['VS Code', vscodeLogo],
]

function LogoChip({ label, logo }) {
  return (
    <span className="mx-2 inline-flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-5 py-3 text-base font-medium text-[#1d1d1f]">
      <img src={logo} alt={`${label} logo`} width="28" height="28" />
      {label}
    </span>
  )
}

export default function SkillsMarquee() {
  return (
    <section className="logo-marquee" id="skills" aria-label="Skills and tools I build with">
      <div className="fp-skills-title-wrap">
        <p className="section-label">What I work with</p>
        <h2>Skills.</h2>
      </div>
      <Marquee pauseOnHover speed="normal" className="[--gap:0.5rem]">
        {tools.map(([label, logo]) => (
          <LogoChip key={label} label={label} logo={logo} />
        ))}
      </Marquee>
    </section>
  )
}
