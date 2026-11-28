import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource/nunito-sans/latin-400.css';
import '@fontsource/nunito-sans/latin-600.css';
import '@fontsource/nunito-sans/latin-700.css';
import '@fontsource/nunito-sans/latin-800.css';
import '@fontsource/nunito-sans/latin-900.css';
import './styles.css';
import './brand.css';
import './play.css';
import './theme.css';
import './movement.css';

createRoot(document.getElementById('root')!).render(<App />);
