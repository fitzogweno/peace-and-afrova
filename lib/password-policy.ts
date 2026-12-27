/** One password rule for every place a password is set (reset page, change-password page). Returns an error message, or '' when acceptable. */
export const MIN_PASSWORD_LENGTH = 12

export function passwordProblem(password: string, email = ''): string {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  if (!/[a-z]/i.test(password) || !/[0-9]/.test(password)) return 'Use both letters and numbers.'
  if (/^(.)\1+$/.test(password)) return 'That password is too simple.'
  const local = email.split('@')[0]?.toLowerCase()
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return 'The password must not contain your email name.'
  return ''
}
