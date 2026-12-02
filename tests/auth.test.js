import { describe, it, expect } from 'vitest';
import { safeNext, checkEmail, checkPassword, friendlyError, afterSignUp } from '../src/auth/helpers.js';
import { dbNameFor } from '../src/accounts/storage.js';

describe('auth helpers', () => {
  it('safeNext sirf apne pages par bhejta hai', () => {
    expect(safeNext('accounts.html')).toBe('accounts.html');
    expect(safeNext('scan.html')).toBe('scan.html');
    expect(safeNext('https://evil.com')).toBe('index.html');
    expect(safeNext('//evil.com')).toBe('index.html');
    expect(safeNext('login.html')).toBe('index.html');
    expect(safeNext(null)).toBe('index.html');
  });
  it('email / password check', () => {
    expect(checkEmail('a@b.co')).toBe('');
    expect(checkEmail('abc')).toContain('valid');
    expect(checkPassword('1234567')).toContain('8');
    expect(checkPassword('12345678')).toBe('');
  });
  it('friendly errors', () => {
    expect(friendlyError({ message: 'Invalid login credentials' })).toBe('Wrong email or password.');
    expect(friendlyError({ message: 'Email not confirmed' })).toContain('confirm your email');
    expect(friendlyError({ message: 'email rate limit exceeded' })).toContain('Too many');
    expect(friendlyError({ message: 'Email address not authorized' })).toContain('not set up');
    expect(friendlyError(null)).toContain('Something went wrong');
  });
  it('afterSignUp', () => {
    expect(afterSignUp({ session: { a: 1 }, user: {} })).toBe('signed-in');
    expect(afterSignUp({ session: null, user: { identities: [] } })).toBe('exists');
    expect(afterSignUp({ session: null, user: { identities: [{}] } })).toBe('confirm');
  });
  it('local database ka naam: pehla user purana data rakhta hai, baaki alag', () => {
    expect(dbNameFor(null, 'u1')).toBe('accounts-db');
    expect(dbNameFor('u1', 'u1')).toBe('accounts-db');
    expect(dbNameFor('u1', 'u2')).toBe('accounts-db-u2');
  });
});