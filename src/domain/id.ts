export function newId(): string {
  // randomUUID is missing on plain-http pages, e.g. testing from a phone over LAN.
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
