import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import { ToastProvider } from './context/ToastContext.jsx'
import { WorkflowProvider } from './context/WorkflowContext.jsx'
// [GENIE | 2026-12-08 17:10 IST] app-wide context-aware assistant (tracks page + user actions)
import { GenieProvider } from './genie/GenieProvider.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename="/agentforgex">
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <WorkflowProvider>
              <GenieProvider>
                <App />
              </GenieProvider>
            </WorkflowProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
