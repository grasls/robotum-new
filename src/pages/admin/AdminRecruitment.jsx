// src/pages/admin/AdminRecruitment.jsx
// Recruitment console: Applications / CV screening / Interviews tabs.
// The active tab lives in ?tab= so reloads and links keep it.
// CV screeners without recruitment access only get the CV screening tab.
import { useSearchParams } from "react-router-dom";
import AdminLayout from "@components/admin/AdminLayout";
import AdminTabs, { AdminTabPanel } from "@components/admin/AdminTabs";
import ApplicationsTab from "@components/admin/recruitment/ApplicationsTab";
import ScreeningTab from "@components/admin/recruitment/ScreeningTab";
import { useAdminAccess } from "@hooks/useAdminAccess";
import InterviewsTab from "@components/admin/recruitment/InterviewsTab";

// `screenerOk`: also shown to CV screeners without recruitment access.
const TABS = [
  { id: "applications", label: "Applications", Panel: ApplicationsTab },
  { id: "screening", label: "CV screening", Panel: ScreeningTab, screenerOk: true },
  { id: "interviews", label: "Interviews", Panel: InterviewsTab },
];
const ID_PREFIX = "recruitment";

export default function AdminRecruitment() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canReadArea } = useAdminAccess();
  // Screeners only (cv_screening, no recruitment grant): just CV screening.
  const tabs = canReadArea("recruitment") ? TABS : TABS.filter((t) => t.screenerOk);
  const active = tabs.find((t) => t.id === searchParams.get("tab")) ?? tabs[0];

  // Switching tabs drops tab-specific params (e.g. the open application ?id=).
  const changeTab = (tabId) =>
    setSearchParams({ tab: tabId }, { replace: true });

  const { Panel } = active;

  return (
    <AdminLayout title="Recruitment">
      <AdminTabs
        tabs={tabs}
        activeId={active.id}
        onChange={changeTab}
        label="Recruitment sections"
        idPrefix={ID_PREFIX}
      />
      <AdminTabPanel id={active.id} idPrefix={ID_PREFIX}>
        <Panel />
      </AdminTabPanel>
    </AdminLayout>
  );
}
