/**
 * Client-side validation for the login / create-account forms.
 * Mirrors the server rules in the platform (auth.ts): email + password
 * required, password at least 6 characters, display name under 100.
 * Server errors are still shown verbatim — this only catches the obvious
 * mistakes before a round-trip. Pure functions, unit-tested.
 */

export function validateEmail(email: string): string | null {
  const v = email.trim();
  if (!v) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'That email address does not look right.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Enter your password.';
  if (password.length < 6) return 'Password must be at least 6 characters.';
  return null;
}

export function validateDisplayName(name: string): string | null {
  if (name.trim().length > 100) return 'Display name must be under 100 characters.';
  return null;
}

/** Create-account form: name is optional, email/password required. */
export function validateSignup(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  return (
    validateDisplayName(input.name) ??
    validateEmail(input.email) ??
    validatePassword(input.password) ??
    (input.password !== input.confirmPassword ? 'Passwords do not match.' : null)
  );
}
