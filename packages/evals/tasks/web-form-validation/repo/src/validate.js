/**
 * Validate a signup form.
 * @param {{ email: string, password: string, confirm: string, age?: number }} form
 * @returns {Record<string, string>} error message per invalid field
 */
export function validateSignup(form) {
  const errors = {};
  if (!form.email.includes('@')) errors.email = 'Enter a valid email address.';
  return errors;
}
