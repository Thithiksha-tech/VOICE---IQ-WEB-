import { AuthProvider } from './context/AuthContext';
import { AnalysisWatcherProvider } from './context/AnalysisWatcherContext';
import { AppRouter } from './routes/AppRouter';

export function App() {
  return (
    <AuthProvider>
      <AnalysisWatcherProvider>
        <AppRouter />
      </AnalysisWatcherProvider>
    </AuthProvider>
  );
}

export default App;
