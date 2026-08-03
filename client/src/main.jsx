import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Surface renderer errors directly in the window so the user can report them
// instead of staring at a blank/blue screen.
function showFatalError(error) {
  const root = document.getElementById('root');
  if (!root) return;

  root.innerHTML = '';
  const container = document.createElement('div');
  container.style.cssText = 'padding: 2rem; font-family: system-ui, sans-serif; color: #e2e8f0; background: #0f172a; min-height: 100vh;';

  const heading = document.createElement('h1');
  heading.textContent = 'Aplikácia sa nespustila';
  heading.style.cssText = 'color: #f87171; margin-bottom: 1rem;';

  const description = document.createElement('p');
  description.textContent = 'Počas štartu aplikácie sa vyskytla chyba. Prosím, skopírujte nasledujúci text a kontaktujte podporu:';
  description.style.marginBottom = '1rem';

  const pre = document.createElement('pre');
  pre.textContent = error;
  pre.style.cssText = 'background: #1e293b; padding: 1rem; border-radius: 0.5rem; overflow: auto; white-space: pre-wrap; word-break: break-word;';

  const button = document.createElement('button');
  button.textContent = 'Skúsiť znova';
  button.style.cssText = 'margin-top: 1rem; padding: 0.5rem 1rem; cursor: pointer; border-radius: 0.25rem; border: none; background: #22c55e; color: #fff; font-weight: 600;';
  button.addEventListener('click', () => location.reload());

  container.append(heading, description, pre, button);
  root.appendChild(container);
}

window.addEventListener('error', (event) => {
  showFatalError(`${event.message}\n${event.filename}:${event.lineno}:${event.colno}\n${event.error?.stack || ''}`);
});

window.addEventListener('unhandledrejection', (event) => {
  showFatalError(`Unhandled Promise rejection: ${event.reason}`);
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
