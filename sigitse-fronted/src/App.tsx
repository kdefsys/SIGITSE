import React from 'react';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/auth-context';
import { AppErrorBoundary } from './components/ui/AppErrorBoundary';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';

const AppContent: React.FC = () => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Dashboard /> : <Login />;
};

export function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;
