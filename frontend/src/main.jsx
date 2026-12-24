import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import './window.css'

// Electron loads via file:// protocol — BrowserRouter can't handle that
// (routes like /settings would try to load a real file and 404).
// HashRouter uses #/settings which works with any protocol.
const Router = window.electronAPI ? HashRouter : BrowserRouter;

// Keep the desktop caption outside the scrollable route and its scrollbar.
if (window.electronAPI?.integratedTitleBar) {
  const titleBar = document.createElement('div')
  titleBar.id = 'window-titlebar'
  titleBar.className = 'studio'
  document.body.prepend(titleBar)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Router>
      <App />
    </Router>
  </StrictMode>,
)
