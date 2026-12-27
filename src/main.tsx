import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel/latin-900.css';
import '@fontsource/eb-garamond/latin-600.css';
import '@fontsource/eb-garamond/latin-600-italic.css';
import '@fontsource/eb-garamond/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/bangers/latin-400.css';
import './styles/fonts.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { preloadClassBackgrounds } from './ui/classBackgrounds';
import './styles.css';

// Start fetching/decoding class-select art during boot, long before the picker opens.
void preloadClassBackgrounds();

createRoot(document.getElementById('root')!).render(<App />);
