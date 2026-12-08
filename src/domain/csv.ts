export function writeCsv(rows: string[][]): string {
  const cell = (value: string) => (/[",\r\n]|^\s|\s$/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)
  return rows.map((row) => row.map(cell).join(',') + '\r\n').join('')
}

/** Reads quoted fields, doubled quotes and line breaks inside quotes. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  const input = text.replace(/^﻿/, '')
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!
    if (quoted) {
      if (char !== '"') value += char
      else if (input[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = false
    } else if (char === '"' && value === '') quoted = true
    else if (char === ',') {
      row.push(value)
      value = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++
      rows.push([...row, value])
      row = []
      value = ''
    } else value += char
  }
  // An unclosed quote means the file was cut off or damaged.
  if (quoted) throw new Error('The file ends in the middle of a quoted value.')
  if (value !== '' || row.length > 0) rows.push([...row, value])
  return rows
}
