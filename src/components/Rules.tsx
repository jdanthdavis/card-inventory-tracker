import { parseRules } from '../domain/rules'
import markdown from '../rules.md?raw'

const SECTIONS = parseRules(markdown)

export function Rules() {
  return (
    <div className="inventory rules">
      <p className="hint">How the app behaves. Tap a topic to open it.</p>
      {SECTIONS.map((section) => (
        <details key={section.title}>
          <summary>{section.title}</summary>
          <ul>
            {section.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
