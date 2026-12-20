import {
  oauthLogin, logout, getUser, getSettings, handleAuthCallback,
  onAuthChange, refreshSession, AuthError, MissingIdentityError,
} from '@netlify/identity';

// Reads the current access token from the Identity session cookie.
async function token() {
  try { await refreshSession(); } catch {}
  const m = document.cookie.match(/(?:^|;\s*)nf_jwt=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

window.PortfolioAuth = {
  oauthLogin, logout, getUser, getSettings, handleAuthCallback,
  onAuthChange, AuthError, MissingIdentityError, token,
};
window.dispatchEvent(new Event('portfolio-auth-ready'));
