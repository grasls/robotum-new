// src/components/admin/recruitment/ScreeningTab.jsx
// "CV screening" tab of /admin/recruitment (hard-skill reviews for now).
// What you get depends on your roles (access_grants, migrations 0013/0015):
//   CV screener (cv_screening write, or admin): "Start screening" opens the
//     full-screen screening mode (?screening=1, so reloads keep it open).
//   Recruitment read: "Results" - dashboard + rated CVs.
//   Recruitment write (recruitment admin): also "Screeners" - profiles,
//     progress and distributing CVs.
// The UI only hides what you can't use; the database enforces it.
import { useSearchParams } from "react-router-dom";
import Button from "@components/ui/Button";
import { useAdminAccess } from "@hooks/useAdminAccess";
import ManageView from "./screening/ManageView";
import ResultsView from "./screening/ResultsView";
import ScreeningModeDialog from "./screening/ScreeningModeDialog";
import { ToggleChip } from "./screening/screeningUi";

const VIEWS = [
  { id: "results", label: "Results", Panel: ResultsView },
  { id: "screeners", label: "Screeners", Panel: ManageView, manageOnly: true },
];

export default function ScreeningTab() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canReadArea, canWriteArea } = useAdminAccess();
  const canScreen = canWriteArea("cv_screening");
  const canView = canReadArea("recruitment");
  const canManage = canWriteArea("recruitment");

  const views = VIEWS.filter((v) => !v.manageOnly || canManage);
  const active = views.find((v) => v.id === searchParams.get("mode")) ?? views[0];
  const screeningOpen = canScreen && searchParams.get("screening") === "1";

  const setParam = (key, value, replace = true) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace },
    );

  const { Panel } = active;

  return (
    <div className="flex flex-col gap-6">
      {canScreen && (
        <section className="card-surface flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
          <div className="max-w-xl">
            <h2 className="text-lg font-semibold text-white">Your CV screening</h2>
            <p className="mt-1 text-sm text-white/70">
              Fill in your skills and how many CVs you can take, then review the
              CVs assigned to you, one after another.
            </p>
          </div>
          <Button onClick={() => setParam("screening", "1", false)}>Start screening</Button>
        </section>
      )}

      {canView && (
        <>
          {views.length > 1 && (
            <div role="group" aria-label="Screening view" className="flex flex-wrap gap-2">
              {views.map((v) => (
                <ToggleChip key={v.id} active={active.id === v.id} onClick={() => setParam("mode", v.id)}>
                  {v.label}
                </ToggleChip>
              ))}
            </div>
          )}
          <Panel />
        </>
      )}

      {!canScreen && !canView && (
        <div className="card-inset p-6 text-sm text-white/70">
          You don&apos;t have access to CV screening.
        </div>
      )}

      {screeningOpen && <ScreeningModeDialog onClose={() => setParam("screening", null)} />}
    </div>
  );
}
