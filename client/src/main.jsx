import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App';
import { AuthProvider } from './lib/auth';
// Cormorant is used only on the client's wealth card.
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/login.css';
import './styles/help.css';
import './styles/feed.css';
import './styles/todo.css';
import './styles/chat.css';
import './styles/mobile.css';
import './styles/card.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <Toaster position="top-right" toastOptions={{ style: { fontFamily: "'Manrope', sans-serif", fontSize: 14, borderRadius: 12 } }} />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
