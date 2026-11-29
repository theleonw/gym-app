import { MotionConfig } from "motion/react";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createHashRouter, Navigate, RouterProvider } from "react-router";
import { envResult } from "@/core/config/env";
import { OnboardingPage } from "@/features/onboarding/OnboardingPage";
import { HomePage } from "@/features/home/HomePage";
import { RoutinesPage } from "@/features/routines/RoutinesPage";
import { GenerateRoutinePage } from "@/features/routines/GenerateRoutinePage";
import { RoutineEditorPage } from "@/features/routines/RoutineEditorPage";
import { ExerciseLibraryPage } from "@/features/exercises/ExerciseLibraryPage";
import { ExerciseDetailPage } from "@/features/exercises/ExerciseDetailPage";
import { WorkoutPage } from "@/features/workout/WorkoutPage";
import { WorkoutSummaryPage } from "@/features/workout/WorkoutSummaryPage";
import { HistoryPage } from "@/features/history/HistoryPage";
import { SessionDetailPage } from "@/features/history/SessionDetailPage";
import { TrackPage } from "@/features/tracking/TrackPage";
import { ProgressPage } from "@/features/progress/ProgressPage";
import { SettingsPage } from "@/features/settings/pages/SettingsPage";
import { ProfileSettingsPage } from "@/features/settings/pages/ProfileSettingsPage";
import { TrainingSettingsPage } from "@/features/settings/pages/TrainingSettingsPage";
import { PlanPage } from "@/features/settings/pages/PlanPage";
import { SyncPage } from "@/features/settings/pages/SyncPage";
import { DiagnosticsPage } from "@/features/settings/pages/DiagnosticsPage";
import { ConfirmProvider, ToastProvider } from "@/shared/ui";
import { ConfigErrorScreen } from "./ConfigErrorScreen";
import { AppLayout } from "./layout/AppLayout";
import { Splash } from "./layout/Splash";
import { ErrorBoundary } from "./layout/ErrorBoundary";
import { RootGuard } from "./layout/RootGuard";
import { AuthProvider } from "./providers/AuthProvider";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "offlineFirst",
      staleTime: 60_000,
      gcTime: 24 * 60 * 60_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
    mutations: { networkMode: "offlineFirst", retry: 0 },
  },
});

// Hash router: funciona igual en el WebView de Capacitor y en el navegador sin configurar el servidor.
const router = createHashRouter([
  {
    element: <RootGuard />,
    children: [
      { path: "/onboarding", element: <OnboardingPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/routines", element: <RoutinesPage /> },
          { path: "/routines/generate", element: <GenerateRoutinePage /> },
          { path: "/routines/:id", element: <RoutineEditorPage /> },
          { path: "/exercises", element: <ExerciseLibraryPage /> },
          { path: "/exercises/:id", element: <ExerciseDetailPage /> },
          { path: "/workout", element: <WorkoutPage /> },
          { path: "/workout/summary/:id", element: <WorkoutSummaryPage /> },
          { path: "/history", element: <HistoryPage /> },
          { path: "/history/:id", element: <SessionDetailPage /> },
          { path: "/track", element: <TrackPage /> },
          { path: "/progress", element: <ProgressPage /> },
          { path: "/settings", element: <SettingsPage /> },
          { path: "/settings/profile", element: <ProfileSettingsPage /> },
          { path: "/settings/training", element: <TrainingSettingsPage /> },
          { path: "/settings/plan", element: <PlanPage /> },
          { path: "/settings/sync", element: <SyncPage /> },
          { path: "/settings/diagnostics", element: <DiagnosticsPage /> },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

// La intro se muestra una vez por arranque (no al volver del segundo plano).
let splashShown = false;

export function App() {
  const [splash, setSplash] = useState(!splashShown);
  if (!envResult.ok) return <ConfigErrorScreen issues={envResult.issues} />;
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <ConfirmProvider>
              <AuthProvider>
                <RouterProvider router={router} />
                {splash && (
                  <Splash
                    onDone={() => {
                      splashShown = true;
                      setSplash(false);
                    }}
                  />
                )}
              </AuthProvider>
            </ConfirmProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
