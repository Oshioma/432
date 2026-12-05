export function uid(prefix = ''): string {
  const r = crypto.getRandomValues(new Uint8Array(9));
  return prefix + Array.from(r, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}
export function uuid(): string {
  return crypto.randomUUID();
}
