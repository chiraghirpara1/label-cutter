import { supabase, configured } from './supabase.js';
import { safeNext, checkEmail, checkPassword, friendlyError, afterSignUp } from './helpers.js';

const $ = (s) => document.querySelector(s);
const next = safeNext(new URLSearchParams(location.search).get('next'));
const here = () => new URL('login.html', location.href).href;
let mode = location.hash.includes('type=recovery') ? 'recovery' : 'login';
let busy = false;

const TITLES = {
  login: ['Welcome back', 'Log in to your account'],
  register: ['Create your account', 'Free to start'],
  forgot: ['Reset password', "We'll email you a reset link"],
  recovery: ['Set a new password', 'Choose a new password for your account'],
};
const email = '<label class="field">Email<input id="email" type="email" autocomplete="email" inputmode="email" required></label>';
const pw = (id, label, auto) => `<label class="field">${label}<input id="${id}" type="password" autocomplete="${auto}" required></label>`;
const show = '<label class="check"><input type="checkbox" id="showPw"> Show password</label>';
const FORMS = {
  login: `${email}${pw('password', 'Password', 'current-password')}${show}<button class="btn" type="submit">Log in</button><button class="linkbtn" type="button" data-mode="forgot">Forgot password?</button>`,
  register: `${email}${pw('password', 'Password (min 8 characters)', 'new-password')}${pw('password2', 'Confirm password', 'new-password')}${show}<button class="btn" type="submit">Create account</button>`,
  forgot: `${email}<button class="btn" type="submit">Send reset link</button><button class="linkbtn" type="button" data-mode="login">Back to log in</button>`,
  recovery: `${pw('password', 'New password (min 8 characters)', 'new-password')}${pw('password2', 'Confirm new password', 'new-password')}${show}<button class="btn" type="submit">Save new password</button>`,
};

function msg(text, type = '') {
  const m = $('#msg');
  m.textContent = text;
  m.className = `msg ${type}`;
  m.hidden = !text;
}

function render() {
  const [h, p] = TITLES[mode];
  $('#title').textContent = h;
  $('#sub').textContent = p;
  $('#form').innerHTML = FORMS[mode];
  $('#tabs').hidden = mode === 'forgot' || mode === 'recovery';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('#email')?.focus();
}

function setBusy(on) {
  busy = on;
  const b = $('#form .btn');
  if (b) b.disabled = on;
}

async function submit() {
  const mail = $('#email')?.value.trim();
  const pass = $('#password')?.value;
  const pass2 = $('#password2')?.value;

  if (mode === 'login') {
    const err = checkEmail(mail) || (pass ? '' : 'Enter your password.');
    if (err) return msg(err, 'err');
    const { error } = await supabase.auth.signInWithPassword({ email: mail, password: pass });
    if (error) return msg(friendlyError(error), 'err');
    return location.replace(next);
  }
  if (mode === 'register') {
    const err = checkEmail(mail) || checkPassword(pass) || (pass === pass2 ? '' : 'Passwords do not match.');
    if (err) return msg(err, 'err');
    const { data, error } = await supabase.auth.signUp({ email: mail, password: pass, options: { emailRedirectTo: here() } });
    if (error) return msg(friendlyError(error), 'err');
    const r = afterSignUp(data);
    if (r === 'signed-in') return location.replace(next);
    if (r === 'exists') { mode = 'login'; render(); $('#email').value = mail; return msg('This email is already registered. Please log in.', 'err'); }
    return msg('Account created. We sent a confirmation link to your email. Open it, then log in.', 'ok');
  }
  if (mode === 'forgot') {
    const err = checkEmail(mail);
    if (err) return msg(err, 'err');
    const { error } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: here() });
    if (error) return msg(friendlyError(error), 'err');
    return msg('If this email is registered, a reset link has been sent. Check your inbox and spam folder.', 'ok');
  }
  // recovery
  const err = checkPassword(pass) || (pass === pass2 ? '' : 'Passwords do not match.');
  if (err) return msg(err, 'err');
  const { error } = await supabase.auth.updateUser({ password: pass });
  if (error) return msg(friendlyError(error), 'err');
  msg('Password updated. Taking you in…', 'ok');
  setTimeout(() => location.replace(next), 1200);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (b) { mode = b.dataset.mode; msg(''); render(); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'showPw') document.querySelectorAll('#password, #password2').forEach((i) => (i.type = e.target.checked ? 'text' : 'password'));
});
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy || !configured) return;
  setBusy(true); msg('');
  try { await submit(); } catch (err) { console.error(err); msg('Network problem. Check your internet and try again.', 'err'); } finally { setBusy(false); }
});

(async () => {
  render();
  if (!configured) return msg('Login is not configured yet (Supabase keys are missing).', 'err');
  supabase.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') { mode = 'recovery'; render(); } });
  const { data: { session } } = await supabase.auth.getSession();
  if (session && mode !== 'recovery') location.replace(next);
})();