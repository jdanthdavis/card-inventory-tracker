export interface RuleSection {
  title: string
  rules: string[]
}

/** Reads rules.md: "## " starts a section, "- " a rule, indented lines continue it. */
export function parseRules(markdown: string): RuleSection[] {
  const sections: RuleSection[] = []
  for (const line of markdown.split(/\r?\n/)) {
    const section = sections.at(-1)
    if (line.startsWith('## ')) sections.push({ title: line.slice(3).trim(), rules: [] })
    else if (section && line.startsWith('- ')) section.rules.push(line.slice(2).trim())
    else if (section?.rules.length && /^\s+\S/.test(line)) {
      section.rules[section.rules.length - 1] += ` ${line.trim()}`
    }
  }
  return sections
}
