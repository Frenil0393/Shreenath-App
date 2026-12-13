import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './styles/tutorial-font.css';
import './styles/apple-tokens.css';
import './styles/desktop.css';
import './styles/glass-workspace.css';
import './styles/settings-tour.css';
import './styles/interactions.css';
import './styles/controls.css';
import './styles/scrolling.css';
import './styles/mobile.css';
import './styles/record-modals.css';
import './styles/liquid-glass.css';
import { MotionConfig } from 'motion/react';
import AppErrorBoundary from './components/AppErrorBoundary';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </AppErrorBoundary>
  </React.StrictMode>,
);
