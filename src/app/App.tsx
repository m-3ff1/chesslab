import { lazy, useEffect } from 'react';
import { createHashRouter, RouterProvider } from 'react-router';
import * as RTooltip from '@radix-ui/react-tooltip';
import { Layout } from './Layout';
import { useProgress } from '@/state/progress';
import { usePrefs } from '@/state/prefs';
import { toast } from '@/state/toast';
import { RouteError } from './RouteError';
import { pieceCss } from '@/board/themes';

const page = <T extends Record<string, unknown>>(loader: () => Promise<T>, name: keyof T) =>
  lazy(async () => ({ default: (await loader())[name] as React.ComponentType }));

const Dashboard = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
const Play = page(() => import('@/features/play/PlayPage'), 'PlayPage');
const Analysis = page(() => import('@/features/analysis/AnalysisPage'), 'AnalysisPage');
const Library = page(() => import('@/features/library/LibraryPage'), 'LibraryPage');
const ReviewIndex = page(() => import('@/features/review/ReviewIndexPage'), 'ReviewIndexPage');
const Review = page(() => import('@/features/review/ReviewPage'), 'ReviewPage');
const Explorer = page(() => import('@/features/explorer/ExplorerPage'), 'ExplorerPage');
const Repertoire = page(() => import('@/features/repertoire/RepertoirePage'), 'RepertoirePage');
const RepertoireEditor = page(() => import('@/features/repertoire/RepertoireEditorPage'), 'RepertoireEditorPage');
const Puzzles = page(() => import('@/features/puzzles/PuzzlesPage'), 'PuzzlesPage');
const Training = page(() => import('@/features/training/TrainingPage'), 'TrainingPage');
const Endgames = page(() => import('@/features/endgames/EndgamesPage'), 'EndgamesPage');
const Studies = page(() => import('@/features/studies/StudiesPage'), 'StudiesPage');
const Study = page(() => import('@/features/studies/StudyPage'), 'StudyPage');
const Performance = page(() => import('@/features/performance/PerformancePage'), 'PerformancePage');
const Academy = page(() => import('@/features/academy/AcademyPage'), 'AcademyPage');
const Lesson = page(() => import('@/features/academy/LessonPage'), 'LessonPage');
const Settings = page(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const About = page(() => import('@/features/settings/AboutPage'), 'AboutPage');

const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'play', element: <Play /> },
      { path: 'analysis', element: <Analysis /> },
      { path: 'library', element: <Library /> },
      { path: 'review', element: <ReviewIndex /> },
      { path: 'review/:gameId', element: <Review /> },
      { path: 'explorer', element: <Explorer /> },
      { path: 'repertoire', element: <Repertoire /> },
      { path: 'repertoire/:id', element: <RepertoireEditor /> },
      { path: 'puzzles', element: <Puzzles /> },
      { path: 'training', element: <Training /> },
      { path: 'endgames', element: <Endgames /> },
      { path: 'studies', element: <Studies /> },
      { path: 'studies/:id', element: <Study /> },
      { path: 'performance', element: <Performance /> },
      { path: 'academy', element: <Academy /> },
      { path: 'academy/:lessonId', element: <Lesson /> },
      { path: 'settings', element: <Settings /> },
      { path: 'about', element: <About /> },
      { path: '*', element: <RouteError notFound /> },
    ],
  },
]);

async function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    const updateSW = registerSW({
      onNeedRefresh() {
        toast('A new version of ChessLab is ready.', 'info', { label: 'Reload', run: () => void updateSW(true) });
      },
      onOfflineReady() {
        toast('ChessLab is ready to work offline.', 'success');
      },
    });
  } catch {
    /* Service worker registration is optional. */
  }
}

export function App() {
  const load = usePrefs((s) => s.load);
  const loaded = usePrefs((s) => s.loaded);
  useEffect(() => {
    void load();
    void useProgress.getState().load();
    void registerServiceWorker();
  }, [load]);
  const pieceSet = usePrefs((s) => s.prefs.pieceSet);
  if (!loaded) return null;
  return (
    <RTooltip.Provider>
      <style>{pieceCss(pieceSet)}</style>
      <RouterProvider router={router} />
    </RTooltip.Provider>
  );
}
