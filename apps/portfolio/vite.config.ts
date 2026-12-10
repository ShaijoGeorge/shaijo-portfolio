import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import {
  buildSnapshotArtifactReport,
  fetchPublishedSnapshotForBuild,
  resolvePortfolioSourceMode,
  type LoadedPublishedSnapshot,
  type SnapshotBuildReport,
} from './src/lib/snapshotLoader.ts';

const VIRTUAL_SNAPSHOT_ID = 'virtual:published-portfolio';
const RESOLVED_VIRTUAL_SNAPSHOT_ID = `\0${VIRTUAL_SNAPSHOT_ID}`;

function createPortfolioSnapshotPlugin(mode: string, command: 'build' | 'serve'): Plugin {
  const repoRoot = path.resolve(import.meta.dirname, '..', '..');
  const rootEnv = loadEnv(mode, repoRoot, '');
  const appEnv = loadEnv(mode, import.meta.dirname, '');
  const mergedEnv: Record<string, string | undefined> = {
    ...rootEnv,
    ...appEnv,
    ...process.env,
  };

  if (command === 'serve' && mode === 'fixture' && !mergedEnv.PORTFOLIO_USE_DEV_FIXTURE) {
    mergedEnv.PORTFOLIO_USE_DEV_FIXTURE = 'true';
  }

  let resolvedMode = resolvePortfolioSourceMode({ command, env: mergedEnv });
  let loadedSnapshot: LoadedPublishedSnapshot | null = null;
  let buildReport: SnapshotBuildReport | null = null;

  return {
    name: 'portfolio-published-snapshot',

    async buildStart() {
      resolvedMode = resolvePortfolioSourceMode({ command, env: mergedEnv });
      loadedSnapshot = null;
      buildReport = null;

      if (resolvedMode.mode === 'vitest-fixture') {
        return;
      }

      if (resolvedMode.mode === 'dev-fixture') {
        console.warn(
          '[portfolio] Explicit dev fixture mode active (dev:fixture / PORTFOLIO_USE_DEV_FIXTURE=true). Production builds never use static mock data.',
        );
        return;
      }

      loadedSnapshot = await fetchPublishedSnapshotForBuild({
        baseUrl: resolvedMode.baseUrl,
      });
      buildReport = buildSnapshotArtifactReport(loadedSnapshot);

      console.info(
        `[portfolio] Loaded & verified snapshot generation #${buildReport.generation} (${buildReport.projectCount} projects, ${buildReport.redirectCount} redirects, sha256:${buildReport.sha256.slice(0, 12)}…)`,
      );
    },

    resolveId(id) {
      if (id === VIRTUAL_SNAPSHOT_ID) {
        return RESOLVED_VIRTUAL_SNAPSHOT_ID;
      }
      return null;
    },

    load(id) {
      if (id !== RESOLVED_VIRTUAL_SNAPSHOT_ID) {
        return null;
      }

      if (resolvedMode.mode === 'vitest-fixture' || resolvedMode.mode === 'dev-fixture') {
        return "export { mockPortfolioData as default } from '/src/data/mockPortfolio.ts';";
      }

      if (!loadedSnapshot) {
        throw new Error(
          'Published snapshot failed to load prior to bundling. Failing build closed.',
        );
      }

      return `export default ${JSON.stringify(loadedSnapshot.data)};`;
    },

    generateBundle() {
      if (command === 'build' && buildReport) {
        this.emitFile({
          type: 'asset',
          fileName: 'snapshot-build-report.json',
          source: `${JSON.stringify(buildReport, null, 2)}\n`,
        });
      }
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), tailwindcss(), createPortfolioSnapshotPlugin(mode, command)],
}));
