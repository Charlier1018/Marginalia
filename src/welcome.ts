export const WELCOME_COOKIE = 'marginalia_welcome=1';

export function initializeWelcome() {
  const root = document.getElementById('root');
  const screen = document.getElementById('welcome-screen');
  const button = document.getElementById('welcome-enter') as HTMLButtonElement | null;
  if (!root || !screen || !button) return;
  if (document.documentElement.dataset.welcome === 'entered') {
    root.removeAttribute('inert');
    screen.hidden = true;
    return;
  }
  button.addEventListener('click', () => {
    if (screen.dataset.phase === 'error') { window.location.reload(); return; }
    if (screen.dataset.phase !== 'ready') return;
    // A session cookie shares the welcome dismissal across tabs, without a permanent preference.
    try { document.cookie = `${WELCOME_COOKIE}; Path=/; SameSite=Lax`; } catch { /* Entry also works when cookies are blocked. */ }
    document.documentElement.dataset.welcome = 'leaving';
    root.removeAttribute('inert');
    root.focus({ preventScroll: true });
    screen.setAttribute('inert', '');
    const finish = () => {
      screen.hidden = true;
      document.documentElement.dataset.welcome = 'entered';
    };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) finish();
    else {
      screen.dataset.phase = 'leaving';
      window.setTimeout(finish, 300);
    }
  });
}

export function updateWelcome(error = '') {
  if (document.documentElement.dataset.welcome !== 'pending') return;
  const screen = document.getElementById('welcome-screen');
  const button = document.getElementById('welcome-enter') as HTMLButtonElement | null;
  const status = document.getElementById('welcome-status');
  if (!screen || !button || !status) return;
  screen.dataset.phase = error ? 'error' : 'ready';
  status.textContent = error || '已准备好，可以翻开这一页。';
  button.hidden = false;
  button.disabled = false;
  button.querySelector('.welcome-button-zh')!.textContent = error ? '重新加载' : '翻开这一页';
  button.querySelector('.welcome-button-en')!.textContent = error ? 'Try again' : 'Turn the page';
}
