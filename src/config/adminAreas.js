// src/config/adminAreas.js
// The admin pages and the access area (public.access_area, migration 0006)
// each one belongs to. `area` must match an access_area enum value: the
// database decides who may read/write it (access_grants + RLS, migration 0009);
// this list only maps pages onto those areas for navigation and UI gating.
// A new admin page = add the enum value in SQL, then add a row here.
// `alsoAreas`: further areas that also open the page (with less inside).
export const ADMIN_AREAS = [
  {
    area: "faqs",
    path: "/admin/faqs",
    label: "FAQs",
    description: "Manage FAQ entries shown on the public site.",
  },
  {
    area: "partners",
    path: "/admin/partners",
    label: "Partners",
    description: "Manage partner logos and links shown on the site.",
  },
  {
    area: "projects",
    path: "/admin/projects",
    label: "Projects",
    description: "Manage project entries shown on the site.",
  },
  {
    area: "events",
    path: "/admin/events",
    label: "Events",
    description: "Manage event entries shown on the site.",
  },
  {
    area: "inventory",
    path: "/admin/inventory",
    label: "Inventory",
    description: "Manage roboTUM inventory and equipment.",
  },
  {
    area: "members",
    path: "/admin/members",
    label: "Members",
    description: "Manage teams, club memberships and member status.",
  },
  {
    // access_area values since 0012 / 0014; RLS in 0013 / 0015.
    //   recruitment read  = sees applications, rated CVs, dashboard
    //   recruitment write = recruitment admin (today: operational)
    //   cv_screening write = CV screener (only the CVs assigned to them);
    //     screeners without recruitment access only get the screening tab.
    // "All areas" grants count for neither.
    area: "recruitment",
    alsoAreas: ["cv_screening"],
    path: "/admin/recruitment",
    label: "Recruitment",
    description: "Applications, CV screening and interviews.",
  },
];

/** Every access area that opens a page (its area + alsoAreas). */
export function adminPageAreas(entry) {
  return entry ? [entry.area, ...(entry.alsoAreas ?? [])] : [];
}

/**
 * Admin pages outside the access-grant system: only profiles.is_admin may open
 * them (nav hides them, AdminRoute blocks them, RLS enforces it).
 */
export const ADMIN_ONLY_PAGES = [
  {
    path: "/admin/access",
    label: "Access",
    description: "Who may read or edit which admin area.",
  },
];

/** The ADMIN_ONLY_PAGES entry for a pathname (also sub-paths), or null. */
export function adminOnlyPageForPath(pathname) {
  return (
    ADMIN_ONLY_PAGES.find(
      (p) => pathname === p.path || pathname.startsWith(`${p.path}/`),
    ) ?? null
  );
}

/** The ADMIN_AREAS entry for a pathname (also matches sub-paths), or null. */
export function adminAreaForPath(pathname) {
  return (
    ADMIN_AREAS.find(
      (a) => pathname === a.path || pathname.startsWith(`${a.path}/`),
    ) ?? null
  );
}
