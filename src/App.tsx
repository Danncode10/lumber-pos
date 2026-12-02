import { useEffect, useState } from "react";
import { appApi, type AppInfo } from "./lib/api";
import { useUpdater } from "./features/updater/useUpdater";
import { UpdateDialog } from "./features/updater/UpdateDialog";
import { AboutDialog } from "./features/about/AboutDialog";
import { TasksPanel } from "./features/tasks/TasksPanel";

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const { status, checkNow, install } = useUpdater();

  useEffect(() => {
    appApi.info().then(setInfo).catch(() => {});
  }, []);

  const update = status.kind === "available" || status.kind === "installing" ? status.update : null;
  const progress = status.kind === "installing" ? (status.percent ?? "unknown") : null;
  const showUpdate = update !== null && (progress !== null || dismissed !== update.version);
  const appName = info?.name ?? document.title;

  return (
    <div className="shell">
      <header className="topbar">
        <span className="topbar__brand">{appName}</span>
        <div className="topbar__actions">
          {update && !showUpdate && (
            <button className="pill" onClick={() => setDismissed(null)}>
              Update available
            </button>
          )}
          <button className="btn btn--ghost" onClick={() => setAboutOpen(true)}>
            About
          </button>
        </div>
      </header>

      <main className="content">
        <TasksPanel />
      </main>

      <footer className="statusbar">
        <span>v{info?.version ?? "…"}</span>
      </footer>

      {showUpdate && update && (
        <UpdateDialog
          appName={appName}
          update={update}
          progress={progress}
          onInstall={() => void install(update)}
          onLater={() => setDismissed(update.version)}
        />
      )}

      {aboutOpen && !showUpdate && (
        <AboutDialog
          info={info}
          status={status}
          onCheck={() => {
            setDismissed(null);
            void checkNow();
          }}
          onClose={() => setAboutOpen(false)}
        />
      )}
    </div>
  );
}
