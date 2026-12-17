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

export default function SkillsMarquee() {
  return (
    <section className="logo-ring-section" aria-label="Tools I build with">
      <div className="logo-ring">
        <div className="logo-ring__center">
          <strong>Tools I</strong>
          <span>build with</span>
        </div>
        <div className="logo-ring__orbit">
          {tools.map(([label, logo], index) => {
            const angle = (360 / tools.length) * index
            return (
              <div
                className="logo-ring__item"
                key={label}
                style={{
                  transform: `rotate(${angle}deg) translate(var(--ring-r)) rotate(${-angle}deg)`,
                }}
              >
                <div className="logo-ring__chip" title={label}>
                  <img src={logo} alt={`${label} logo`} width="34" height="34" />
                  <span>{label}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
