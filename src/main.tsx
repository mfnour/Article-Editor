import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { loadAppState } from './utils/storage';
import './index.css';

const root = createRoot(document.getElementById('root')!);
void loadAppState().then(state => root.render(<App initialState={state} />));
