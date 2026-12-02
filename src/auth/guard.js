import { supabase, configured } from './supabase.js';
import { setStorageUser } from '../accounts/storage.js';

const toLogin = () => {
  const page = location.pathname.split('/').pop() || 'index.html';
  location.replace(`login.html?next=${encodeURIComponent(page)}`);
  return new Promise(() => {}); // redirect hone tak aage ka code mat chalao
};

function addLogout(user) {
  const nav = document.querySelector('.switch, .nav');
  if (!nav) return;
  const a = document.createElement('a');
  a.href = '#';
  a.textContent = '⎋ Log out';
  a.title = user.email || '';
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    await supabase.auth.signOut();
    location.replace('login.html');
  });
  nav.append(a);
}

/** Har page ke sabse upar chalao: login na ho to login page par bhej deta hai. */
export async function requireLogin() {
  if (!configured) {
    document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Login is not configured (Supabase keys are missing). See README.</p>';
    document.documentElement.classList.add('authed');
    return new Promise(() => {});
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return toLogin();
  setStorageUser(session.user.id);
  document.documentElement.classList.add('authed');
  addLogout(session.user);
  supabase.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.replace('login.html'); });
  return session.user;
}  