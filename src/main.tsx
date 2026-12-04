import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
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
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
}
void start();
