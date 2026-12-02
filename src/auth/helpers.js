// Login page ke chhote pure functions (test ho sakte hain).
export function safeNext(v) {
  return /^[a-z]+\.html$/.test(v || '') && v !== 'login.html' ? v : 'index.html';
}

export function checkEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((e || '').trim()) ? '' : 'Enter a valid email address.';
}

export function checkPassword(p) {
  return (p || '').length >= 8 ? '' : 'Password must be at least 8 characters.';
}

export function friendlyError(err) {
  const raw = String(err?.message || err || '');
  const m = raw.toLowerCase();
  if (m.includes('invalid login')) return 'Wrong email or password.';
  if (m.includes('not confirmed')) return 'Please confirm your email first. Check your inbox and spam folder.';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return 'Too many attempts. Please wait a few minutes and try again.';
  if (m.includes('not authorized')) return 'The email service is not set up for outside users yet. Please contact the site owner.';
  if (m.includes('same password')) return 'Choose a password different from your old one.';
  return raw || 'Something went wrong. Please try again.';
}

/** signUp ke result se pata chalta hai: seedha login, email pehle se hai, ya email confirm karni hai. */
export function afterSignUp(data) {
  if (data?.session) return 'signed-in';
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return 'exists';
  return 'confirm';
}