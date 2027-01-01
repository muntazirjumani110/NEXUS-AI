/** Entry point: React app ko index.html ke #root element mein mount karta hai. */
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
// Shared theme, layout aur responsive mobile styles load karta hai.
import './styles.css';
createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
