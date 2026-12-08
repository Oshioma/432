import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './ui/App';
import { installDoubleTap } from './lib/doubleTap';

installDoubleTap();

createRoot(document.getElementById('root')!).render(<App />);
