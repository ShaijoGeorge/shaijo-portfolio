import { Navigate, Route, Routes } from 'react-router';
import { PublicOnlyRoute } from './components/auth/PublicOnlyRoute';
import { RequireOwnerRoute } from './components/auth/RequireOwnerRoute';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import { CMS_PLACEHOLDER_MODULES } from './lib/cmsModules';
import type { CmsSupabaseClient } from './lib/supabaseClient';
import { AuthRecoveryPage } from './pages/AuthRecoveryPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExperienceEditorPage } from './pages/ExperienceEditorPage';
import { ExperiencePage } from './pages/ExperiencePage';
import { ExperiencePreviewPage } from './pages/ExperiencePreviewPage';
import { LoginPage } from './pages/LoginPage';
import { ModulePlaceholderPage } from './pages/ModulePlaceholderPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProjectEditorPage } from './pages/ProjectEditorPage';
import { ProjectPreviewPage } from './pages/ProjectPreviewPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SkillCategoryEditorPage } from './pages/SkillCategoryEditorPage';
import { SkillCategoryPreviewPage } from './pages/SkillCategoryPreviewPage';
import { SkillEditorPage } from './pages/SkillEditorPage';
import { SkillPreviewPage } from './pages/SkillPreviewPage';
import { SkillsPage } from './pages/SkillsPage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';

export interface AppProps {
  clientOverride?: CmsSupabaseClient;
}

function UnauthorizedRouteGuard() {
  const { status } = useAuth();

  if (status === 'authorized_owner') {
    return <Navigate to="/" replace />;
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }
  if (status === 'password_recovery') {
    return <Navigate to="/auth/recovery" replace />;
  }
  if (status === 'unauthorized_non_owner') {
    return <UnauthorizedPage />;
  }

  return <RequireOwnerRoute />;
}

export function CmsRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route path="/auth/recovery" element={<AuthRecoveryPage />} />

      <Route path="/unauthorized" element={<UnauthorizedRouteGuard />} />

      <Route element={<RequireOwnerRoute />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/new" element={<ProjectEditorPage />} />
        <Route path="/projects/:projectId/edit" element={<ProjectEditorPage />} />
        <Route path="/projects/:projectId/preview" element={<ProjectPreviewPage />} />
        <Route path="/experience" element={<ExperiencePage />} />
        <Route path="/experience/new" element={<ExperienceEditorPage />} />
        <Route path="/experience/:experienceId/edit" element={<ExperienceEditorPage />} />
        <Route path="/experience/:experienceId/preview" element={<ExperiencePreviewPage />} />
        <Route path="/skills" element={<SkillsPage />} />
        <Route path="/skills/new" element={<SkillEditorPage />} />
        <Route path="/skills/:skillId/edit" element={<SkillEditorPage />} />
        <Route path="/skills/:skillId/preview" element={<SkillPreviewPage />} />
        <Route path="/skills/categories/new" element={<SkillCategoryEditorPage />} />
        <Route path="/skills/categories/:categoryId/edit" element={<SkillCategoryEditorPage />} />
        <Route path="/skills/categories/:categoryId/preview" element={<SkillCategoryPreviewPage />} />
        {CMS_PLACEHOLDER_MODULES.map((mod) => (
          <Route
            key={mod.key}
            path={mod.path}
            element={
              <ModulePlaceholderPage
                moduleKey={
                  mod.key as Exclude<
                    typeof mod.key,
                    'dashboard' | 'projects' | 'experience' | 'skills'
                  >
                }
              />
            }
          />
        ))}
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export function App({ clientOverride }: AppProps) {
  return (
    <AuthProvider clientOverride={clientOverride}>
      <CmsRoutes />
    </AuthProvider>
  );
}
