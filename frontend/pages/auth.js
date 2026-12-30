const { html } = require('../html');
const { plant } = require('../plant');

function authPage(mode, values = {}) {
  const signup = mode === 'signup';
  const recover = mode === 'recover';
  return html`
<div class="auth-grid">
<section class="pitch">
  <div class="hero">${plant(30, 150)}</div>
  <p class="letter">Keep your promise to yourself, and help someone keep theirs.</p>
  <p>Write down your resolution under a made-up name. Record each day, and get encouragement, help and honest opinions from others doing the same.</p>
  <p class="hint">No email. No real name. No photos. No follower counts.</p>
</section>
<section class="auth">
  <h1>${signup ? 'Create your account' : recover ? 'Reset your password' : 'Welcome back'}</h1>
  <p>${recover ? 'Use the recovery code you saved when you joined.' : signup ? 'Everyone here writes under a made-up name that we pick for you.' : 'Your resolutions are where you left them.'}</p>
  <form method="post" action="/${mode}" class="panel">
    <label>Sign-in name <small>Only for signing in. Nobody else sees it.</small>
      <input name="username" value="${values.username}" required maxlength="30" autocomplete="username"></label>
    ${recover && html`<label>Recovery code <input name="code" required maxlength="40" autocomplete="off"></label>`}
    <label>${recover ? 'New password' : 'Password'} ${(signup || recover) && html`<small>At least 8 characters</small>`}
      <input type="password" name="password" required minlength="${signup || recover ? 8 : 1}" maxlength="200" autocomplete="${signup || recover ? 'new-password' : 'current-password'}"></label>
    ${signup && html`<p class="hint">Don't use your real name. By joining you agree to the <a href="/rules">rules and privacy terms</a>.</p>`}
    ${!recover && html`<input type="hidden" name="timezone" id="tz">`}
    <button>${signup ? 'Create account' : recover ? 'Reset password' : 'Sign in'}</button>
  </form>
  ${mode === 'login' && html`<p><a href="/recover">Forgot your password?</a></p>`}
  <p>${signup ? html`Already a member? <a href="/login">Sign in</a>` : recover ? html`<a href="/login">Back to sign in</a>` : html`New here? <a href="/signup">Create an account</a>`}</p>
</section>
</div>
${!recover && html`<script src="/tz.js"></script>`}`;
}

const welcomePage = (pen, code, next = '/') => html`
<h1>Hello, ${pen}</h1>
<p>That is your name here. Now save this recovery code. It is the only way back in if you forget your password, and we show it once.</p>
<p class="code">${code}</p>
<p><a class="button" href="${next}">I've saved it, continue</a></p>`;

module.exports = { authPage, welcomePage };
