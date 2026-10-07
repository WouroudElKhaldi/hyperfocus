import i18next from "i18next";
import {
  Link,
  Outlet,
  type RouteComponent,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
} from "@tanstack/react-router";
import App from "./App.tsx";

import Today from "./features/today/pages/Today.tsx";

// Every page of the website as a typed route (P3-04, TanStack Router). The addresses are the same as before, so old
// links and bookmarks keep working. Links and navigation are checked against this list: a link to a page that doesn't
// exist, or without the parameter a page needs, is a type error. Pages load the first time they are opened.

const Tasks = lazyRouteComponent(() => import("./features/tasks/pages/Tasks.tsx"));
const Notes = lazyRouteComponent(() => import("./features/notes/pages/Notes.tsx"));
const Goals = lazyRouteComponent(() => import("./features/goals/pages/Goals.tsx"));
const Skills = lazyRouteComponent(() => import("./features/skills/pages/Skills.tsx"));
const Review = lazyRouteComponent(() => import("./features/review/pages/Review.tsx"));
const Wins = lazyRouteComponent(() => import("./features/wins/pages/Wins.tsx"));
const Backup = lazyRouteComponent(() => import("./features/settings/pages/Backup.tsx"));
const Books = lazyRouteComponent(() => import("./features/books/pages/Books.tsx"));
const BookDetail = lazyRouteComponent(() => import("./features/books/pages/BookDetail.tsx"));
const Study = lazyRouteComponent(() => import("./features/study/pages/Study.tsx"));
const Calendar = lazyRouteComponent(() => import("./features/calendar/pages/Calendar.tsx"));
const Posts = lazyRouteComponent(() => import("./features/posts/pages/Posts.tsx"));
const PostEditor = lazyRouteComponent(() => import("./features/posts/pages/PostEditor.tsx"));
const Emails = lazyRouteComponent(() => import("./features/emails/pages/Emails.tsx"));
const EmailEditor = lazyRouteComponent(() => import("./features/emails/pages/EmailEditor.tsx"));
const Jobs = lazyRouteComponent(() => import("./features/jobs/pages/Jobs.tsx"));
const JobDetail = lazyRouteComponent(() => import("./features/jobs/pages/JobDetail.tsx"));
const Chat = lazyRouteComponent(() => import("./features/chat/pages/Chat.tsx"));
const Pet = lazyRouteComponent(() => import("./features/pet/pages/Pet.tsx"));
const Profile = lazyRouteComponent(() => import("./features/profile/pages/Profile.tsx"));
const Privacy = lazyRouteComponent(() => import("./features/settings/pages/Privacy.tsx")); // P5-12
const ConnectionsHelp = lazyRouteComponent(() => import("./features/settings/pages/ConnectionsHelp.tsx")); // how to get each key
const Radar = lazyRouteComponent(() => import("./features/radar/pages/Radar.tsx")); // P6-27: Job Radar
// the admin dashboard's sections (P5-06; a separate dashboard since P5-16, see features/admin/AdminApp.tsx)
const AdminOverview = lazyRouteComponent(() => import("./features/admin/pages/Admin.tsx"));
const AdminPeople = lazyRouteComponent(() => import("./features/admin/pages/Admin.tsx"), "AdminPeople");
const AdminFlags = lazyRouteComponent(() => import("./features/admin/pages/Admin.tsx"), "AdminFlags");
const AdminJobs = lazyRouteComponent(() => import("./features/admin/pages/Admin.tsx"), "AdminJobs");
const AdminActivity = lazyRouteComponent(() => import("./features/admin/pages/Admin.tsx"), "AdminActivity");
const AdminSettings = lazyRouteComponent(() => import("./features/admin/pages/Admin.tsx"), "AdminSettings");
const AdminPoints = lazyRouteComponent(() => import("./features/admin/pages/AdminPoints.tsx")); // P3-38: how points work
// the design system page (P3-02): development only, so it never ships in the built app
// development pages: in development, and in the browser-test build (pnpm build:e2e sets VITE_DEV_PAGES); never in the app you use
const DEV_PAGES = import.meta.env.DEV || import.meta.env["VITE_DEV_PAGES"] === "1";
const DevUi = DEV_PAGES ? lazyRouteComponent(() => import("./features/dev/pages/DevUi.tsx")) : null;
// every pet drawing on one page (P3-15), for the visual test: development only too
const PetGallery = DEV_PAGES ? lazyRouteComponent(() => import("./features/dev/pages/PetGallery.tsx")) : null;
// plays every generated track and lists the silent ones (P3-16)
const SoundCheck = DEV_PAGES ? lazyRouteComponent(() => import("./features/dev/pages/SoundCheck.tsx")) : null;

/** An address that isn't a page: say so kindly, with one way back. */
function NotFound() {
  return (
    <>
      <h1>{i18next.t("misc.noSuchPage")}</h1>
      <p className="sub">{i18next.t("misc.linkMayBeOld")}</p>
      <Link className="btn primary" to="/">
        {i18next.t("misc.backToToday")}
      </Link>
    </>
  );
}

const root = createRootRoute({ component: App, notFoundComponent: NotFound });
const page = <P extends string>(path: P, component: RouteComponent) =>
  createRoute({ getParentRoute: () => root, path, component });
// The admin dashboard (P5-16) at its secret address (ADMIN_KEY): one parent route whose first part must look like a key
// (16+ letters, digits, - or _), so a short unknown address is still the app's "no such page". Whether the key is right
// is asked of the API (AdminApp). Its sections are the children.
const ADMIN_KEY_SHAPE = /^[A-Za-z0-9_-]{16,}$/; // (App.tsx has the same shape)
const adminRoot = createRoute({
  getParentRoute: () => root,
  path: "$adminKey",
  component: Outlet,
  // anything else that is one unknown word (/sign-up, /foo …) stays the app's "no such page"
  beforeLoad: ({ params }) => {
    if (!ADMIN_KEY_SHAPE.test(params.adminKey)) throw notFound();
  },
});
const adminPage = <P extends string>(path: P, component: RouteComponent) => createRoute({ getParentRoute: () => adminRoot, path, component });

const routes = [
  page("/", Today),
  page("/notes", Notes),
  page("/tasks", Tasks),
  page("/goals", Goals),
  page("/skills", Skills),
  page("/review", Review),
  page("/wins", Wins),
  page("/backup", Backup),
  page("/books", Books),
  page("/books/$slug", BookDetail),
  page("/study", Study),
  page("/calendar", Calendar),
  page("/posts", Posts),
  page("/posts/$id", PostEditor),
  page("/emails", Emails),
  page("/emails/$id", EmailEditor),
  page("/jobs", Jobs),
  page("/radar", Radar),
  page("/jobs/$id", JobDetail),
  page("/chat", Chat),
  page("/pet", Pet),
  page("/profile", Profile),
  adminRoot.addChildren([
    adminPage("/", AdminOverview),
    adminPage("/people", AdminPeople),
    adminPage("/activity", AdminActivity),
    adminPage("/settings", AdminSettings),
    adminPage("/flags", AdminFlags),
    adminPage("/jobs", AdminJobs),
    adminPage("/points", AdminPoints),
  ]),
  page("/help/connections", ConnectionsHelp),
  page("/privacy", Privacy),
] as const;
const devRoutes = DevUi && PetGallery && SoundCheck ? [page("/dev/ui", DevUi), page("/dev/pet", PetGallery), page("/dev/sound", SoundCheck)] : [];

export const router = createRouter({
  routeTree: root.addChildren([...routes, ...devRoutes]),
  scrollRestoration: false,
  defaultPreload: "intent", // a page's code starts loading when you point at or focus its link, so it opens at once
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
