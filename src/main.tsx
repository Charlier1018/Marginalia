import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ProgressSession from './ProgressSession';
import './styles.css';
import './theme.css';
import './botanical.css';
import './colorRoles.css';
import { initializeWelcome } from './welcome';
import { authClient } from './auth';

initializeWelcome();
// Consume the login callback before the hash router replaces its URL fragment.
async function start() {
  if (authClient) await authClient.auth.getSession();
  const env = (import.meta as ImportMeta & {env: Record<string,string | undefined>}).env;
  const enabled = env.VITE_ACCOUNT_PROGRESS_SYNC === undefined
    ? env.MODE === 'production'
    : env.VITE_ACCOUNT_PROGRESS_SYNC === 'true';
  const Root = enabled ? ProgressSession : App;
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);
}
void start();
