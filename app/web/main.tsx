import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource-variable/sofia-sans-extra-condensed/wght.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { guardPage } from './gestures';
import { start } from './store';
import { language, languages } from './words';

// The library saves the language at the first visit. While there is only one, that is no choice, so a later language of the browser still counts.
if (languages.length === 1) localStorage.removeItem('PARAGLIDE_LOCALE');
document.documentElement.lang = language();
guardPage();
void start();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
