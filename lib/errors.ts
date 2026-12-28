/** Readable message from anything that was thrown. Handles Error, Supabase error objects ({ message }) and plain strings. */
export function errMsg(e: unknown): string {
  if (typeof e === 'string') return e
  if (e && typeof e === 'object' && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message
  return 'Unknown error'
}
