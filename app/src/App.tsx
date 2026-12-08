import { Component, lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Button, Spinner } from './components/ui';
import HomePage from './modules/home/HomePage';
import ProbabilityPage from './modules/probability';
import SqlListPage from './modules/sql/SqlListPage';

// DuckDB и CodeMirror грузятся отдельными чанками — только когда нужны
const SqlTaskPage = lazy(() => import('./modules/sql/SqlTaskPage'));
const ProbTaskPage = lazy(() => import('./modules/probability/ProbTaskPage'));
const SettingsPage = lazy(() => import('./modules/settings/SettingsPage'));
const AbTestPage = lazy(() => import('./modules/abtest'));
const ExperimentPage = lazy(() => import('./modules/abtest/ExperimentPage'));
// дерево метрик рендерит Markdown — его стек (~300 КБ) не должен попадать в первый экран
const MetricsPage = lazy(() => import('./modules/metrics'));
const ReviewPage = lazy(() => import('./modules/metrics/ReviewPage'));
const MetricTaskPage = lazy(() => import('./modules/metrics/MetricTaskPage'));
// кейсы с запечатанными разборами весят заметно — отдельный чанк
const CasesPage = lazy(() => import('./modules/cases'));
const CasePage = lazy(() => import('./modules/cases/CasePage'));
const ProjectsPage = lazy(() => import('./modules/projects'));
const ProjectPage = lazy(() => import('./modules/projects/ProjectPage'));
const ProgressPage = lazy(() => import('./modules/progress/ProgressPage'));
// собеседование тянет редактор SQL, DuckDB и разборы — тоже отдельным чанком
const InterviewPage = lazy(() => import('./modules/interview/InterviewPage'));

function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
      <Spinner /> Загрузка…
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <h1 className="text-xl font-semibold">Что-то пошло не так</h1>
        <p className="mt-2 font-mono text-sm break-words text-slate-500">
          {this.state.error.message}
        </p>
        <Button className="mt-5" variant="primary" onClick={() => window.location.reload()}>
          Перезагрузить страницу
        </Button>
      </div>
    );
  }
}

export default function App() {
  return (
    <HashRouter>
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="sql" element={<SqlListPage />} />
              <Route path="sql/:id" element={<SqlTaskPage />} />
              <Route path="probability" element={<ProbabilityPage />} />
              <Route path="probability/:id" element={<ProbTaskPage />} />
              <Route path="ab" element={<AbTestPage />} />
              <Route path="ab/:expId" element={<ExperimentPage />} />
              <Route path="metrics" element={<MetricsPage />} />
              <Route path="metrics/review" element={<ReviewPage />} />
              <Route path="metrics/task/:id" element={<MetricTaskPage />} />
              <Route path="cases" element={<CasesPage />} />
              <Route path="cases/:id" element={<CasePage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="projects/:id" element={<ProjectPage />} />
              <Route path="progress" element={<ProgressPage />} />
              <Route path="interview" element={<InterviewPage />} />
              <Route path="interview/:id" element={<InterviewPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </HashRouter>
  );
}
