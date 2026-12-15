/**
 * Validate a signup form.
 * @param {{ email: string, password: string, confirm: string, age?: number }} form
 * @returns {Record<string, string>} error message per invalid field
 */
export function validateSignup(form) {
  const errors = {};
  const at = form.email.indexOf('@');
  if (at < 1 || !form.email.slice(at + 1).includes('.')) errors.email = 'Enter a valid email address.';
  if (form.password.length < 8 || !/\d/.test(form.password)) {
    errors.password = 'Use at least 8 characters including a digit.';
  }
  if (form.confirm !== form.password) errors.confirm = 'The passwords do not match.';
  if (form.age !== undefined && (!Number.isInteger(form.age) || form.age < 13 || form.age > 120)) {
    errors.age = 'Enter an age from 13 to 120.';
  }
  return errors;
}
