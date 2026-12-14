import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
// Polices servies par l'appli elle-même (plus de requête vers Google Fonts, donc plus d'IP envoyée à Google).
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import '@fontsource-variable/literata/opsz.css'
import '@fontsource-variable/literata/opsz-italic.css'
import './app.css'
import App from './App'

registerSW({ immediate: true })
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
