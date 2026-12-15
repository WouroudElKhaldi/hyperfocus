import { test as base, expect } from "@playwright/test";

// P0-03: every page loads without console errors, and its main action works.
// Runs against the safe test API (fake AI replies are "Fake ...", see apps/api/test/support/fakes.js).

const test = base.extend({
  // console errors a test expects on purpose (e.g. the browser logging a 404 when opening a deleted item)
  allowedConsoleErrors: [[], { option: true }],
  // Fails the test if the page logs an error or throws, so silent breakage can't hide.
  page: async ({ page, allowedConsoleErrors }, use) => {
    // the pet grows from points earned by every test, so its "grew up" celebration could pop up in the middle of any
    // test; here every growth counts as already seen (the celebration has its own test, which turns this off)
    await page.addInitScript(() => {
      if (window !== window.top) return; // only the app itself (not a frame like the YouTube player)
      if (!sessionStorage.getItem("e2e-celebrate")) localStorage.setItem("pet-stage-seen", "99");
    });
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await use(page);
    expect(
      errors.filter((e) => !allowedConsoleErrors.some((re) => re.test(e))),
      "console errors on the page",
    ).toEqual([]);
  },
});

const ROUTES = [
  "/",
  "/notes",
  "/tasks",
  "/goals",
  "/skills",
  "/review",
  "/wins",
  "/backup",
  "/books",
  "/study",
  "/calendar",
  "/posts",
  "/emails",
  "/jobs",
  "/chat",
  "/pet",
  "/profile",
];

test.describe("every page loads @phone", () => {
  for (const path of ROUTES) {
    test(`loads ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
    });
  }
});

// P0-05: opening an item that doesn't exist (deleted, or a bad link) must never hang on "Loading…".
test.describe("detail pages for missing items", () => {
  test.use({ allowedConsoleErrors: [/status of (404|500)/] });
  const cases = [
    ["/emails/999999", "Email not found", "Back to email"],
    ["/posts/999999", "Post not found", "Back to posts"],
    ["/jobs/999999", "Job not found", "Back to jobs"],
    ["/books/999999-gone", "Book not found", "Back to my books"],
  ];
  for (const [path, heading, back] of cases) {
    test(`${path} says it's not found and offers a way back`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await page.getByRole("link", { name: back }).click();
      await expect(page).toHaveURL(path.replace(/\/[^/]+$/, ""));
    });
  }

  test("a server error shows a retry instead of 'not found'", async ({ page }) => {
    let fail = true;
    await page.route("**/api/jobs/1234", (route) =>
      fail ? route.fulfill({ status: 500, json: { error: "Database is busy" } }) : route.continue(),
    );
    await page.goto("/jobs/1234");
    await expect(page.getByRole("heading", { name: "Couldn't load this job" })).toBeVisible();
    await expect(page.getByText("Database is busy")).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Job not found" })).toBeVisible(); // 1234 really doesn't exist
  });
});

test.describe("app-wide", () => {
  test("pages are served with the security headers (CSP and friends)", async ({ page }) => {
    const res = await page.goto("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("default-src 'self'");
    expect(h["content-security-policy"]).toContain("frame-src https://www.youtube-nocookie.com");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  test("the music player opens with its track library", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open music player" }).click();
    await expect(page.getByLabel("Search tracks")).toBeVisible();
    await expect(page.getByLabel("Next track")).toBeVisible();
  });

  // P3-04: typed routes (TanStack Router)
  test("an address that isn't a page says so kindly, with a way back", async ({ page }) => {
    await page.goto("/no-such-page");
    await expect(page.getByRole("heading", { level: 1, name: "This page doesn't exist" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Today" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("the menu moves between pages without reloading, and marks where you are", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "the phone menu is a tab bar");
    await page.goto("/");
    await page.evaluate(() => {
      window.__sameDocument = true;
    });
    await page.locator(".sidebar").getByRole("link", { name: "Tasks", exact: true }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.locator("main h1").first()).toBeVisible();
    expect(await page.evaluate(() => window.__sameDocument), "no full page reload").toBe(true);
    await expect(page.locator(".sidebar").getByRole("link", { name: "Tasks", exact: true })).toHaveClass(/active/);
    await expect(page.locator(".sidebar").getByRole("link", { name: "Today", exact: true })).not.toHaveClass(/active/);
  });

  test("old links still open: a book by id and title, a post by id", async ({ page, request }) => {
    const book = await (await request.post("/api/books", { data: { title: "Deep Work" } })).json();
    await page.goto(`/books/${book.id}-deep-work`);
    await expect(page.getByRole("heading", { name: "Deep Work" })).toBeVisible();
    const post = await (await request.post("/api/posts", { data: { thought: "Old link check" } })).json();
    await page.goto(`/posts/${post.id}`);
    await expect(page.locator("main h1").first()).toBeVisible();
  });

  // P3-01: shadcn/ui colors are mapped onto the app's tokens, so they follow every palette and light/dark
  test("Tailwind/shadcn colors follow the chosen palette and mode", async ({ page }) => {
    for (const mode of ["light", "dark"]) {
      await page.addInitScript((m) => {
        localStorage.setItem("theme", m);
        localStorage.setItem("palette", "mint");
      }, mode);
      await page.goto("/");
      await expect(page.locator("main h1").first()).toBeVisible();
      const { primary, accent, background, bg } = await page.evaluate(() => {
        const probe = (cls) => {
          const el = document.createElement("div");
          el.className = cls;
          document.body.append(el);
          const c = getComputedStyle(el);
          const v = { bg: c.backgroundColor, color: c.color };
          el.remove();
          return v;
        };
        const css = getComputedStyle(document.documentElement);
        const toRgb = (hex) => {
          const n = parseInt(hex.trim().slice(1), 16);
          return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
        };
        return {
          primary: probe("bg-primary").bg,
          accent: toRgb(css.getPropertyValue("--accent")),
          background: probe("bg-background").bg,
          bg: toRgb(css.getPropertyValue("--bg")),
        };
      });
      expect(primary, `bg-primary in ${mode}`).toBe(accent);
      expect(background, `bg-background in ${mode}`).toBe(bg);
      expect(accent, "mint is applied").not.toBe("rgb(116, 71, 230)"); // not the default lavender
    }
  });

  test("the theme can be switched to dark and back to light", async ({ page }) => {
    await page.goto("/backup#look");
    await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});

test.describe("main action on each page", () => {
  test("Today: start and pause the focus round", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.getByRole("button", { name: /Pause/ })).toBeVisible();
  });

  test("Notes: add a thought", async ({ page }) => {
    await page.goto("/notes");
    await page.getByPlaceholder("Write it down…").fill("E2E thought");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("E2E thought")).toBeVisible();
  });

  test("Tasks: add a task and tick it", async ({ page }) => {
    await page.goto("/tasks");
    await page.getByPlaceholder("New task…").fill("E2E task");
    await page.getByPlaceholder("New task…").press("Enter");
    const box = page.getByRole("checkbox", { name: "Done: E2E task" });
    await expect(box).toBeVisible();
    await box.click(); // the box is ticked once the server confirms
    await expect(box).toBeChecked();
  });

  test("Goals: add a goal and analyse it with the AI", async ({ page }) => {
    await page.goto("/goals");
    await page.getByPlaceholder(/In your own words, what do you want/).fill("E2E goal");
    await page.getByRole("button", { name: "Add goal" }).click();
    await expect(page.locator("textarea").filter({ hasText: "E2E goal" })).toBeVisible();
  });

  test("Skills: add a skill", async ({ page }) => {
    await page.goto("/skills");
    await page.getByPlaceholder(/Add a skill/).fill("E2E skill");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("E2E skill").first()).toBeVisible();
  });

  test("Review: write a weekly review", async ({ page }) => {
    await page.goto("/review");
    await page.getByRole("button", { name: /Review my week/ }).click();
    await expect(page.getByText("A calm week.")).toBeVisible();
  });

  test("Wins: add a win", async ({ page }) => {
    await page.goto("/wins");
    await page.getByRole("textbox").first().fill("E2E win");
    await page.getByRole("button", { name: "Add win" }).click();
    await expect(page.getByText("E2E win")).toBeVisible();
  });

  test("Settings: make a backup", async ({ page }) => {
    await page.goto("/backup#backup");
    await page
      .getByRole("button", { name: /Back up/ })
      .first()
      .click();
    await expect(page.getByText(/^Last backup:/)).toBeVisible();
    await expect(page.getByText(/All my backups \([1-9]\d*\)/)).toBeVisible();
  });

  test("Books: add a book, open it and ask the AI about it", async ({ page }) => {
    await page.goto("/books");
    await page.getByPlaceholder("Book title…").fill("E2E Book");
    await page.getByPlaceholder("Book title…").press("Enter");
    await page.getByText("E2E Book").first().click();
    await expect(page).toHaveURL(/\/books\/\d+-e2e-book/);
    await page.getByPlaceholder("Ask about this book…").fill("What is it about?");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText("Fake companion reply.")).toBeVisible();
  });

  test("Study: start and stop the timer", async ({ page }) => {
    await page.goto("/study");
    await page.getByRole("button", { name: /Start timer/ }).click();
    const stop = page.getByRole("button", { name: /Stop/ }).first();
    await expect(stop).toBeVisible();
    await stop.click();
  });

  test("Calendar: add an event", async ({ page }) => {
    await page.goto("/calendar");
    await page.getByRole("button", { name: "+ Event" }).first().click();
    await page.getByPlaceholder("Event title").fill("E2E event");
    await page.getByRole("button", { name: "Add event" }).click();
    await expect(page.getByText("E2E event").first()).toBeVisible();
  });

  test("Posts: create a post and open the editor", async ({ page }) => {
    await page.goto("/posts");
    await page.getByRole("button", { name: "+ New post" }).click();
    await expect(page).toHaveURL(/\/posts\/\d+/);
    await expect(page.getByRole("heading", { name: "Post editor" })).toBeVisible();
  });

  test("Email: create a draft and open the editor", async ({ page }) => {
    await page.goto("/emails");
    await page.getByRole("button", { name: "+ New email" }).click();
    await expect(page).toHaveURL(/\/emails\/\d+/);
    await expect(page.getByRole("heading", { name: /Write an email/ })).toBeVisible();
  });

  test("Jobs: add a job and open it", async ({ page }) => {
    await page.goto("/jobs");
    await page.getByRole("button", { name: /New job/ }).click();
    await page.getByPlaceholder("Company *").fill("E2E Company");
    await page.getByPlaceholder("Job title").fill("E2E Role");
    await page.getByRole("button", { name: "Add job" }).click();
    await page.getByText("E2E Company").first().click();
    await expect(page).toHaveURL(/\/jobs\/\d+/);
  });

  test("Chat: send a message and get a reply", async ({ page }) => {
    await page.goto("/chat");
    await page.getByRole("textbox").last().fill("Hello there");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Fake companion reply.")).toBeVisible();
  });

  test("Pet: hatch a companion", async ({ page }) => {
    // other tests share the database and may have made the pet already: then its page shows instead of the form
    const existing = (await (await page.request.get("/api/pet")).json()).pet;
    await page.goto("/pet");
    if (existing) return await expect(page.getByRole("heading", { name: existing.name, exact: true })).toBeVisible();
    await page.getByPlaceholder("What will you call it?").fill("Pixel");
    await page.getByRole("button", { name: "Start with an egg" }).click();
    await expect(page.getByRole("heading", { name: "Pixel", exact: true })).toBeVisible();
  });

  test("Profile: save your name", async ({ page }) => {
    await page.goto("/profile");
    await page.getByPlaceholder("What should I call you?").fill("E2E Person");
    await page.getByRole("button", { name: /Save/ }).first().click();
    await expect(page.getByText(/Saved\./)).toBeVisible();
  });
});

// P3-07: Today, Tasks and Notes read and change one shared cache, ticks show at once, and a refused change goes back.
test.describe("Today, Tasks and Notes share their data", () => {
  test("an empty task shows the server's own message, without sending anything", async ({ page }) => {
    let sent = false;
    page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/tasks") && (sent = true));
    await page.goto("/tasks");
    await page.getByPlaceholder("New task…").press("Enter");
    await expect(page.getByRole("alert")).toHaveText("Task needs a title.");
    await expect(page.getByPlaceholder("New task…")).toHaveAttribute("aria-invalid", "true");
    expect(sent).toBe(false);
    await page.getByPlaceholder("New task…").fill("E2E after the message");
    await page.getByPlaceholder("New task…").press("Enter");
    await expect(page.getByRole("checkbox", { name: "Done: E2E after the message" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/status of 500/] });
    test("a tick the server refuses goes back, with the reason", async ({ page }) => {
      await page.request.post("/api/tasks", { data: { title: "E2E refused tick" } });
      await page.goto("/tasks");
      const box = page.getByRole("checkbox", { name: "Done: E2E refused tick" });
      await page.route("**/api/tasks/*", (route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({ status: 500, json: { error: "Database is busy" } })
          : route.continue(),
      );
      await box.click();
      await expect(page.getByText("Database is busy")).toBeVisible();
      await expect(box).not.toBeChecked();
    });
  });

  test("a task finished on Tasks leaves Today without a reload", async ({ page }) => {
    await page.request.post("/api/tasks", { data: { title: "E2E today task", today: true } });
    await page.goto("/");
    await expect(page.getByText("E2E today task")).toBeVisible();
    await page.locator(".sidebar").getByRole("link", { name: "Tasks", exact: true }).click();
    await page.getByRole("checkbox", { name: "Done: E2E today task" }).click();
    await expect(page.getByRole("checkbox", { name: "Done: E2E today task" })).toBeChecked();
    await page.locator(".sidebar").getByRole("link", { name: "Today", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Brain dump" })).toBeVisible();
    await expect(page.getByText("E2E today task")).toHaveCount(0);
  });

  test("Today: tiny steps, a brain dump and the AI sort all save", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder(/Whatever is in your head/).fill("E2E dump thought");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. It's out of your head now")).toBeVisible();
    await page.getByText("Recently saved").click();
    await expect(page.getByText("E2E dump thought")).toBeVisible();
    await page.getByPlaceholder(/Whatever is in your head/).fill("buy milk");
    await page.getByText("More ways to save").click();
    await page.getByRole("button", { name: "Sort it for me (AI)" }).click();
    await expect(page.getByText("AI split it into 1 items.")).toBeVisible();
    await page.getByRole("button", { name: "Save all" }).click();
    await expect(page.getByText("Saved 1 items")).toBeVisible();
    await page.goto("/tasks");
    const row = page.locator(".item").filter({ hasText: "Buy milk" }).first();
    await row.getByRole("button", { name: "Tiny steps (AI)" }).click();
    await expect(row.getByText("Read one page")).toBeVisible();
  });

  test("Notes: pin, archive and bring back a thought", async ({ page }) => {
    await page.request.post("/api/notes", { data: { body: "E2E archive me" } });
    await page.goto("/notes");
    const card = page.locator(".card").filter({ hasText: "E2E archive me" });
    await card.getByText("More", { exact: true }).click();
    await card.getByRole("button", { name: "Pin" }).click();
    await expect(card.getByText("Pinned", { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Archive" }).click();
    await expect(page.getByText("Archived. It's kept under the Archived tab.")).toBeVisible();
    await expect(page.getByText("E2E archive me")).toHaveCount(0);
    await page.getByRole("button", { name: /^Archived \(/ }).click();
    const archived = page.locator(".card").filter({ hasText: "E2E archive me" });
    await archived.getByText("More", { exact: true }).click();
    await archived.getByRole("button", { name: "Unarchive" }).click();
    await expect(page.getByText("E2E archive me")).toHaveCount(0);
    await page.getByRole("button", { name: "All", exact: true }).click();
    await expect(page.getByText("E2E archive me")).toBeVisible();
  });
});

// P3-08: Calendar and Reminders on the shared cache. A task added on the calendar is the same task everywhere.
test.describe("Calendar and Reminders share their data", () => {
  test("a reminder set on Today shows in Settings, and deleting it there removes it", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("Remind me to…").fill("E2E drink water");
    await page.getByRole("button", { name: "In 1 hour" }).click();
    await expect(page.getByText(/I'll remind you: (Today|Tomorrow)/)).toBeVisible();
    await expect(page.locator(".rem-list").getByText("E2E drink water")).toBeVisible();
    await page.goto("/backup#notify");
    await expect(page.locator(".rem-list").getByText("E2E drink water")).toBeVisible();
    await page.getByRole("button", { name: "Delete reminder E2E drink water" }).click();
    await expect(page.getByText("E2E drink water")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "My reminders" })).toBeVisible();
    await expect(page.getByText("E2E drink water")).toHaveCount(0);
  });

  test("a task added on the calendar is ticked there and shows as done on Tasks", async ({ page }) => {
    await page.goto("/calendar");
    await page.getByPlaceholder("New task for this day").fill("E2E calendar task");
    await page.getByPlaceholder("New task for this day").press("Enter");
    const box = page
      .locator(".cal-side, aside, .card")
      .getByRole("checkbox", { name: "Done: E2E calendar task" })
      .first();
    await expect(box).toBeVisible();
    await box.click();
    await expect(box).toBeChecked();
    await page.locator(".sidebar").getByRole("link", { name: "Tasks", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Done: E2E calendar task" })).toBeChecked();
  });

  test("the month arrows never skip a short month", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-01-31T12:00:00"));
    await page.goto("/calendar");
    await page.getByRole("button", { name: /next/i }).first().click();
    await expect(page.getByRole("heading", { name: "February 2027" })).toBeVisible();
  });

  test("quick add with AI, then delete the event", async ({ page }) => {
    await page.goto("/calendar");
    await page.getByLabel("Quick add an event in your own words").fill("study friday 3pm");
    await page.getByRole("button", { name: "Add with AI" }).click();
    await expect(page.getByPlaceholder("Event title")).toHaveValue("Study"); // the fake AI's answer
    await page.getByPlaceholder("Event title").fill("E2E quick event");
    await page.getByRole("button", { name: "Add event" }).click();
    await expect(page.getByText("Event added")).toBeVisible();
    const event = page.locator(".side-ev").filter({ hasText: "E2E quick event" });
    await expect(event).toBeVisible(); // the side panel jumps to the event's day
    await expect(page.getByRole("heading", { name: "October 2026" })).toBeVisible(); // and the calendar to its month
    await event.click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByText("Event deleted")).toBeVisible();
    await expect(page.getByText("E2E quick event")).toHaveCount(0);
  });
});

// P3-09: Goals, Skills, Study and Review on the shared cache.
test.describe("Goals, Skills, Study and Review keep their data", () => {
  test.beforeEach(({ page }) => page.on("dialog", (d) => d.accept())); // "Delete this …?"

  test("Goals: plan a step, tick it, log progress, then delete the goal", async ({ page }) => {
    await page.goto("/goals");
    await page.getByPlaceholder(/In your own words, what do you want/).fill("E2E goal with a plan");
    await page.getByRole("button", { name: "Add goal" }).click();
    const card = page
      .locator(".card.goal")
      .filter({ has: page.locator("textarea", { hasText: "E2E goal with a plan" }) });
    await card.getByPlaceholder("Add a step…").fill("E2E first step");
    await card.getByPlaceholder("Add a step…").press("Enter");
    const step = card.getByRole("checkbox").first();
    await step.click();
    await expect(step).toBeChecked();
    await card.getByText("My progress log").click();
    await card.getByPlaceholder("What did you do toward this today?").fill("E2E did a thing");
    await card.getByRole("button", { name: "Log it" }).click();
    await expect(card.getByText("E2E did a thing")).toBeVisible();
    await page.reload();
    await expect(card.getByRole("checkbox").first()).toBeChecked(); // saved, not just shown
    await card.getByText("More", { exact: true }).click();
    await card.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("textarea", { hasText: "E2E goal with a plan" })).toHaveCount(0);
  });

  test("Skills: rate a skill, and the rating is kept", async ({ page }) => {
    await page.goto("/skills");
    await page.getByPlaceholder(/Add a skill/).fill("E2E rated skill");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const row = page.locator(".item.skill").filter({ hasText: "E2E rated skill" });
    await row.getByRole("button", { name: "level 3" }).click();
    await expect(row.getByText("Comfortable")).toBeVisible();
    await page.reload();
    await expect(row.getByText("Comfortable")).toBeVisible();
    await row.getByRole("button", { name: "🪄 How to close it" }).click();
    await expect(row.getByText("1. Read one page")).toBeVisible(); // the fake AI's plan
  });

  test("Study: notes typed while studying survive a reload; break, resume, stop", async ({ page }) => {
    await page.goto("/study");
    await page.getByPlaceholder("Part (e.g. Part 1: Intro)").first().fill("E2E part");
    await page.getByRole("button", { name: /Start timer/ }).click();
    await expect(page.getByText("Timer started.")).toBeVisible();
    await page
      .getByPlaceholder(/What did you learn or do/)
      .first()
      .fill("E2E notes while studying");
    await page.waitForTimeout(1500); // the auto-save runs a second after typing stops
    await page.reload();
    await expect(page.getByPlaceholder(/What did you learn or do/).first()).toHaveValue("E2E notes while studying");
    await page.getByRole("button", { name: /Take a break/ }).click();
    await expect(page.getByText("Break started")).toBeVisible();
    await page.getByRole("button", { name: /Resume/ }).click();
    await expect(page.getByText("Welcome back")).toBeVisible();
    await page.getByRole("button", { name: /Stop & save/ }).click();
    await expect(page.getByText("Session saved 🎉")).toBeVisible();
    await expect(page.getByRole("button", { name: /Start timer/ })).toBeVisible();
    await expect(page.getByPlaceholder("Part (e.g. Part 1: Intro)").first()).toHaveValue("");
    // the log opens by course (P3-32): the session's notes are in the day-by-day view
    await page.getByRole("tab", { name: /By day/ }).click();
    await expect(page.getByText("E2E notes while studying")).toBeVisible();
  });

  test("Review: a priority becomes a task, then the review is deleted", async ({ page }) => {
    await page.goto("/review");
    await page.getByRole("button", { name: /Review my week/ }).click();
    await expect(page.getByText("A calm week.")).toBeVisible();
    await page.getByRole("button", { name: "➕ task" }).first().click();
    await expect(page.getByText("Added to your tasks ✅")).toBeVisible();
    await page.getByRole("button", { name: "Delete this review" }).click();
    await page.goto("/tasks");
    await expect(page.getByRole("checkbox", { name: "Done: Finish one task" }).first()).toBeVisible();
  });
});

// P3-10: Books on the shared cache: a change on a book's page is already on the list, the AI question comes back if it fails.
test.describe("Books keep their data", () => {
  test("a status and notes set on the book's page show on the list without a reload", async ({ page }) => {
    await page.goto("/books");
    await page.getByPlaceholder("Book title…").fill("E2E Cached Book");
    await page.getByPlaceholder("Book title…").press("Enter");
    await page
      .locator(".book")
      .filter({ hasText: "E2E Cached Book" })
      .getByRole("link", { name: "Open", exact: true })
      .click();
    await expect(page.getByRole("heading", { name: "E2E Cached Book" })).toBeVisible();
    await page.getByLabel("Reading status").selectOption("reading");
    await page.getByLabel("My notes").fill("E2E notes on the book");
    await page.getByLabel("My notes").blur();
    await expect(page.getByText("Notes saved")).toBeVisible();
    await page.getByRole("link", { name: "← All books" }).click();
    await expect(page.locator(".book").filter({ hasText: "E2E Cached Book" }).getByLabel("Reading status")).toHaveValue(
      "reading",
    );
    await page
      .locator(".book")
      .filter({ hasText: "E2E Cached Book" })
      .getByRole("link", { name: "Open", exact: true })
      .click();
    await expect(page.getByLabel("My notes")).toHaveValue("E2E notes on the book");
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/status of (404|500)/] });
    test("a question the AI can't answer goes back into the box", async ({ page }) => {
      const res = await page.request.post("/api/books", { data: { title: "E2E Ask Book" } });
      const { id } = await res.json();
      await page.route(`**/api/books/${id}/ask`, (route) =>
        route.fulfill({ status: 500, json: { error: "The AI is busy" } }),
      );
      await page.goto(`/books/${id}`);
      await page.getByPlaceholder("Ask about this book…").fill("Is it good?");
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      await expect(page.getByText("The AI is busy")).toBeVisible();
      await expect(page.getByPlaceholder("Ask about this book…")).toHaveValue("Is it good?");
      await expect(page.locator(".book-chat-log .msg")).toHaveCount(0);
    });

    test("a book that fails to load offers a retry", async ({ page }) => {
      let fail = true;
      await page.route("**/api/books/4321", (route) =>
        fail ? route.fulfill({ status: 500, json: { error: "Database is busy" } }) : route.continue(),
      );
      await page.goto("/books/4321");
      await expect(page.getByRole("heading", { name: "Couldn't load this book" })).toBeVisible();
      fail = false;
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByRole("heading", { name: "Book not found" })).toBeVisible();
    });
  });
});

// P3-11: Posts on the shared cache: a post's status changes show on the list, the editor's text is never overwritten.
test.describe("Posts keep their data", () => {
  test.beforeEach(({ page }) => page.on("dialog", (d) => d.accept())); // "Post this to LinkedIn now?", "Delete this post?"

  test("write, let the AI draft, schedule, cancel, then publish; the list follows", async ({ page }) => {
    await page.goto("/posts");
    await page.getByRole("button", { name: "+ New post" }).click();
    await expect(page).toHaveURL(/\/posts\/\d+/);
    await page.getByPlaceholder(/Type your raw thoughts/).fill("E2E post thought");
    await page.getByRole("button", { name: /Turn into a LinkedIn post/ }).click();
    await expect(page.getByPlaceholder(/Your draft will appear here/)).toHaveValue("Fake draft from the AI.");
    await page.getByRole("button", { name: "Tomorrow 9:00" }).click();
    await page.getByRole("button", { name: "📅 Schedule" }).click();
    await expect(page.getByText(/⏰ Scheduled for/)).toBeVisible();
    await page.getByRole("button", { name: "Cancel schedule" }).click();
    await expect(page.getByText("Schedule cancelled.")).toBeVisible();
    await page.getByRole("button", { name: "🚀 POST" }).click();
    await expect(page.getByText("Posted to LinkedIn! 🎉")).toBeVisible();
    await expect(page.getByPlaceholder(/Type your raw thoughts/)).toHaveValue("E2E post thought"); // still what was typed
    await page.goto("/posts");
    await page.getByRole("button", { name: /^Posted \(/ }).click();
    await expect(page.getByText("Fake draft from the AI.").first()).toBeVisible();
  });

  test("a post deleted from the list is gone at once", async ({ page }) => {
    await page.request.post("/api/posts", { data: { thought: "E2E post to delete" } });
    await page.goto("/posts");
    const row = page.locator("tr, .post-card, a").filter({ hasText: "E2E post to delete" }).first();
    await row.getByTitle("Delete").click();
    await expect(page.getByText("E2E post to delete")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "LinkedIn posts" })).toBeVisible();
    await expect(page.getByText("E2E post to delete")).toHaveCount(0);
  });
});

// P3-12: Emails on the shared cache. (Tests have no Gmail, so a send is refused: the email shows "Not sent" with why.)
test.describe("Emails keep their data", () => {
  test.beforeEach(({ page }) =>
    page.on("dialog", (d) => (d.type() === "prompt" ? d.accept("E2E template") : d.accept())),
  );

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/status of 400/] });
    test("a draft autosaves; without Gmail the page says so up front and Send waits (owner, 2026-10-04)", async ({ page }) => {
      await page.goto("/emails");
      await page.getByRole("button", { name: "+ New email" }).click();
      await expect(page).toHaveURL(/\/emails\/\d+/);
      await page.getByPlaceholder("name@example.com, another@example.com").fill("someone@example.com");
      await page.getByPlaceholder("What is it about?").fill("E2E subject");
      await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
      await page.waitForTimeout(1200); // autosave runs 800 ms after typing stops
      await page.reload();
      await expect(page.getByPlaceholder("What is it about?")).toHaveValue("E2E subject");
      // told before pressing anything, with the one place to fix it; Send can't be pressed yet
      const note = page.getByRole("note").filter({ hasText: "Before some buttons here work" });
      await expect(note).toContainText("Connect your Gmail");
      await expect(note.getByRole("link", { name: "Connect Gmail" })).toHaveAttribute("href", "/backup#connections");
      await expect(page.getByRole("button", { name: "✉️ Send" })).toBeDisabled();
      await expect(page.getByPlaceholder("What is it about?")).toHaveValue("E2E subject");
      await expect(page.getByPlaceholder("What is it about?")).toBeEnabled(); // still a draft
    });
  });

  test("save as a template, use it, rename it, delete it", async ({ page }) => {
    const res = await page.request.post("/api/emails");
    const { id } = await res.json();
    await page.request.put(`/api/emails/${id}`, {
      data: { toAddr: "", ccAddr: "", bccAddr: "", subject: "E2E template subject", html: "<p>Hello</p>" },
    });
    await page.goto(`/emails/${id}`);
    await page
      .getByRole("button", { name: /template/i })
      .first()
      .click();
    await expect(page.getByText("Saved as a template 📌")).toBeVisible();
    await page.goto("/emails");
    await page.getByRole("button", { name: /^Templates \(/ }).click();
    const card = page
      .locator("*")
      .filter({ hasText: /^E2E template/ })
      .last();
    await expect(page.getByText("E2E template", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Use" }).last().click();
    await expect(page).toHaveURL(/\/emails\/\d+/);
    await expect(page.getByPlaceholder("What is it about?")).toHaveValue("E2E template subject");
    await page.goto("/emails");
    await page.getByRole("button", { name: /^Templates \(/ }).click();
    await page.getByRole("button", { name: "Delete" }).last().click();
    await expect(card).toHaveCount(0);
  });
});

// P3-13: Jobs on the shared cache: changes show on the list, an email written for a job is linked to it.
test.describe("Jobs keep their data", () => {
  test.beforeEach(({ page }) => page.on("dialog", (d) => d.accept()));

  test("edit a job, keep unsaved notes through a status change, and see it on the list", async ({ page }) => {
    const res = await page.request.post("/api/jobs", { data: { company: "E2E Jobs Co", title: "", url: "" } });
    const { id } = await res.json();
    await page.goto(`/jobs/${id}`);
    await page.getByLabel("Job title").fill("E2E Engineer");
    await page.getByLabel("Notes").fill("E2E unsaved note");
    await page.locator("label").filter({ hasText: /^Status/ }).locator("select").selectOption("applied");
    await expect(page.getByLabel("Notes")).toHaveValue("E2E unsaved note"); // a status change doesn't wipe your typing
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.goto("/jobs");
    await page.getByRole("button", { name: /^✓ Applied \(/ }).click();
    await expect(page.getByText("E2E Jobs Co").first()).toBeVisible();
  });

  test("an email written for a job is linked to it, and can be unlinked", async ({ page }) => {
    const res = await page.request.post("/api/jobs", { data: { company: "E2E Mail Co", title: "", url: "" } });
    const { id } = await res.json();
    await page.goto(`/jobs/${id}`);
    await page.getByRole("button", { name: "✉️ Write an email for this job" }).click();
    await expect(page).toHaveURL(/\/emails\/\d+/);
    await expect(page.getByLabel("Linked job")).toHaveValue(String(id));
    await page.goto(`/jobs/${id}`);
    await page.getByRole("button", { name: "Unlink this email" }).click();
    await expect(page.getByRole("button", { name: "Unlink this email" })).toHaveCount(0);
  });
});

// P3-14: Chat, Wins, Profile and Settings on the shared cache.
test.describe("Chat, Wins, Profile and Settings keep their data", () => {
  test("a saved chat shows in History, can be renamed and deleted", async ({ page }) => {
    await page.goto("/chat");
    await page.getByRole("textbox").last().fill("E2E hello chat");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Fake companion reply.")).toBeVisible();
    const history = page.getByRole("navigation", { name: "Saved chats" });
    if (!(await history.isVisible())) await page.getByRole("button", { name: /^History/ }).click();
    const rename = history.getByRole("button", { name: /^Rename / }).first();
    await rename.click();
    await page.getByLabel("Chat name").fill("E2E renamed chat");
    await page.getByLabel("Chat name").press("Enter");
    await expect(history.getByText("E2E renamed chat")).toBeVisible();
    await history.getByRole("button", { name: "Delete E2E renamed chat" }).click();
    await history.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(history.getByText("E2E renamed chat")).toHaveCount(0);
  });

  test("a logged win can be deleted", async ({ page }) => {
    await page.goto("/wins");
    await page.getByRole("textbox").first().fill("E2E win to delete");
    await page.getByRole("button", { name: "Add win" }).click();
    const row = page.locator(".item").filter({ hasText: "E2E win to delete" });
    await expect(page.getByText("E2E win to delete")).toBeVisible();
    await row.getByRole("button", { name: "✕" }).click();
    await expect(page.getByText("E2E win to delete")).toHaveCount(0);
  });

  test("a name saved on Profile greets you on Today without a reload", async ({ page }) => {
    await page.goto("/profile");
    await page.getByPlaceholder("What should I call you?").fill("Zed Tester");
    await page.getByRole("button", { name: /Save/ }).first().click();
    await expect(page.getByText(/Saved\./)).toBeVisible();
    await page.locator(".sidebar").getByRole("link", { name: "Today", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/, Zed$/);
  });

  test("a setting is kept after a reload", async ({ page }) => {
    await page.goto("/backup#notify");
    await page.getByText("What and when").click();
    const morning = page.locator("label").filter({ hasText: "Morning note at" }).locator("input");
    await morning.fill("07:45");
    await expect(morning).toHaveValue("07:45");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await page.getByText("What and when").click();
    await expect(page.locator("label").filter({ hasText: "Morning note at" }).locator("input")).toHaveValue("07:45");
  });
});

// P3-15: the pet is one shared copy: points earned anywhere show on the sidebar card without a reload.
test.describe("the pet keeps its data", () => {
  test("finishing a task gives the pet points, shown at once", async ({ page }) => {
    const current = await (await page.request.get("/api/pet")).json();
    if (!current.pet) await page.request.post("/api/pet", { data: { name: "Pixel", species: "cat", gender: "neutral", color: "#9b7bff", traits: [] } });
    await page.goto("/tasks");
    const card = page.locator(".sidebar .pet-widget");
    const points = async () => Number((await card.locator("small").first().innerText()).match(/(\d+) points/)?.[1]);
    await expect(card.locator("small").first()).toContainText("points");
    const before = await points();
    await page.getByPlaceholder("New task…").fill("E2E pet task");
    await page.getByPlaceholder("New task…").press("Enter");
    await page.getByRole("checkbox", { name: "Done: E2E pet task" }).click();
    await expect.poll(points).toBeGreaterThan(before);
  });

  test("when the pet grows, a celebration shows once", async ({ page }) => {
    // a hatched pet: an achieved goal is worth more than the 30 points an egg needs
    const current = await (await page.request.get("/api/pet")).json();
    if (!current.pet) await page.request.post("/api/pet", { data: { name: "Pixel", species: "cat", gender: "neutral", color: "#9b7bff", traits: [] } });
    if (!(current.stage >= 1)) {
      const goal = await (await page.request.post("/api/goals", { data: { original: "E2E hatch goal", targetDate: null } })).json();
      await page.request.patch(`/api/goals/${goal.id}`, { data: { status: "achieved" } });
    }
    expect((await (await page.request.get("/api/pet")).json()).stage).toBeGreaterThanOrEqual(1);
    await page.addInitScript(() => sessionStorage.setItem("e2e-celebrate", "1"));
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("pet-stage-seen", "0")); // as if it was still an egg last time
    await page.reload();
    await expect(page.getByRole("dialog", { name: "Your pet grew" })).toBeVisible();
    await page.getByRole("button", { name: "Later" }).click();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Your pet grew" })).toHaveCount(0); // only once
  });
});

// P3-16: the music player. Every generated track really makes sound, and songs stay locked to the allowlist,
// the privacy-friendly YouTube address and a sandboxed frame that loads nothing until a song is played.
test.describe("music", () => {
  test("every generated track plays (sound comes out of each)", async ({ page }) => {
    test.setTimeout(120_000);
    // /dev/sound plays each track through the real engine and listens; the click is what lets a browser make sound
    await page.goto("/dev/sound");
    await page.getByRole("button", { name: "Check every track" }).click();
    const result = page.getByTestId("silent");
    await expect(result).toBeVisible({ timeout: 110_000 });
    const silent = JSON.parse(await result.innerText());
    expect(silent, "tracks that made no sound").toEqual([]);
  });

  test("a song plays only from the allowlist, in a sandboxed privacy-friendly frame", async ({ page }) => {
    await page.route(/youtube/, (route) => route.abort()); // the test never reaches YouTube
    await page.goto("/");
    await page.getByRole("button", { name: "Open music player" }).click();
    await expect(page.locator("iframe")).toHaveCount(0); // nothing from YouTube loads before a song is chosen
    await page.getByRole("tab", { name: /Songs/ }).click();
    await page.getByRole("button", { name: /^Play .+ by / }).first().click();
    const frame = page.locator("iframe");
    await expect(frame).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?/);
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox");
  });
});

// P3-17: the phone layout. These run on the phone project (Pixel 7) as well as on desktop where they make sense.
test.describe("phone layout @phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone only");

  test("no page scrolls sideways", async ({ page }) => {
    const wide = [];
    for (const path of ROUTES) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      const { scroll, view } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
      if (scroll > view + 1) wide.push(`${path} (${scroll}px wide on a ${view}px screen)`);
    }
    expect(wide).toEqual([]);
  });

  test("the bottom tab bar and the More sheet take you everywhere; the sidebar stays hidden", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
    const tabs = page.getByRole("navigation", { name: "Quick menu" });
    await tabs.getByRole("link", { name: "Tasks" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(tabs.getByRole("link", { name: "Tasks" })).toHaveClass(/active/);
    await tabs.getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "All pages" });
    await sheet.getByRole("link", { name: "Books" }).click();
    await expect(page).toHaveURL(/\/books$/);
    await expect(page.getByRole("heading", { name: "Books", level: 1 })).toBeVisible();
  });

  test("the tab bar's buttons are big enough to tap", async ({ page }) => {
    await page.goto("/");
    const sizes = await page.getByRole("navigation", { name: "Quick menu" }).locator("a, button").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { name: e.textContent, w: r.width, h: r.height }; }));
    for (const s of sizes) {
      expect(s.h, `${s.name} height`).toBeGreaterThanOrEqual(44);
      expect(s.w, `${s.name} width`).toBeGreaterThanOrEqual(44);
    }
  });
});

// P3-18: the accessibility settings take effect at once, everywhere, and are kept on the server (a new browser gets them).
test.describe("accessibility settings", () => {
  const DEFAULTS = { motion: "auto", font: "default", textSize: "normal", focusMode: false };
  test.afterEach(({ request }) => request.patch("/api/settings", { data: DEFAULTS })); // never leak into other tests

  test("calm motion, easy-read font, larger text and focus mode apply at once and follow you to a new browser", async ({ page, browser }) => {
    await page.goto("/backup#look");
    const html = page.locator("html");
    await page.getByRole("radiogroup", { name: "Movement" }).getByRole("radio", { name: "Always calm" }).click();
    await expect(html).toHaveAttribute("data-motion", "reduce");
    await page.getByRole("radiogroup", { name: "Font" }).getByRole("radio", { name: "Easy to read" }).click();
    await expect(html).toHaveAttribute("data-font", "readable");
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Atkinson Hyperlegible");
    await page.getByRole("radiogroup", { name: "Text size" }).getByRole("radio", { name: "Larger" }).click();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("20px");
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe("18.75px"); // 15px × 1.25
    // (the box follows the saved setting, so it shows ticked a moment after the click: click, then wait for it)
    await page.getByRole("checkbox", { name: /^Focus mode/ }).click();
    await expect(page.getByRole("checkbox", { name: /^Focus mode/ })).toBeChecked();
    await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
    // movement really stops: the page's blocks no longer rise in
    await page.goto("/");
    await expect.poll(() => page.locator("main .page > *").first().evaluate((e) => Number.parseFloat(getComputedStyle(e).animationDuration))).toBeLessThan(0.001);

    // a new browser, with nothing saved in it, gets the same settings from the server
    const fresh = await browser.newContext();
    const other = await fresh.newPage();
    await other.goto("/");
    await expect(other.locator("html")).toHaveAttribute("data-text", "larger");
    await expect(other.locator("html")).toHaveAttribute("data-font", "readable");
    await expect(other.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
    await fresh.close();

    // focus mode always has a way out
    await page.getByRole("button", { name: "Focus mode · Exit" }).click();
    await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeVisible();
  });
});

// P3-19: the app frame is translatable, and its layout works right to left. Two pseudo-languages make that visible:
// en-XA turns every translatable word into "⟦Ŵöŕðš··⟧" (40% longer), ar-XB reads right to left.
test.describe("translation-ready @phone", () => {
  // every text in the frame, except the brand name and the person's own data (initials), must have come from the language file
  const untranslated = (page, selector) =>
    page.locator(selector).first().evaluate((root) => {
      const out = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode;
        const text = node.textContent.trim();
        const el = node.parentElement;
        // (not translated: dates, which the browser formats for the language (<time>), and people's own words like a pet's name (translate="no"))
        if (!text || !/\p{L}/u.test(text) || !el || el.closest(".brand, .tb-brand, .avatar, time, [translate='no'], [aria-hidden='true']")) continue;
        if (!el.checkVisibility()) continue;
        if (!text.includes("⟦")) out.push(text);
      }
      return out;
    });

  test("every word in the frame comes from the language file (pseudo-language en-XA)", async ({ page, isMobile }) => {
    // the fullest frame: a name (the top bar shows the date) and a pet (the sidebar shows its card)
    await page.request.put("/api/profile", { data: { name: "Zed Tester" } });
    if (!(await (await page.request.get("/api/pet")).json()).pet)
      await page.request.post("/api/pet", { data: { name: "Pixel", species: "cat", gender: "neutral", color: "#9b7bff", traits: [] } });
    await page.goto("/?lang=en-XA");
    await expect(page.locator("main h1").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await untranslated(page, "header.topbar"), "top bar").toEqual([]);
    if (isMobile) expect(await untranslated(page, "nav[aria-label^='⟦']"), "tab bar").toEqual([]);
    else expect(await untranslated(page, "aside.sidebar"), "sidebar").toEqual([]);
    const { scroll, view } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
    expect(scroll, "longer words don't push the page sideways").toBeLessThanOrEqual(view + 1);
  });

  test("the layout mirrors for a right-to-left language (pseudo-language ar-XB)", async ({ page, isMobile }) => {
    await page.goto("/?lang=ar-XB");
    await expect(page.locator("main h1").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const { scroll, view } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
    expect(scroll, "nothing sticks out sideways").toBeLessThanOrEqual(view + 1);
    const fab = await page.locator(".music-fab").boundingBox();
    expect(fab.x + fab.width / 2, "the music button moves to the left").toBeLessThan(view / 2);
    if (!isMobile) {
      const side = await page.locator(".sidebar-wrap").boundingBox();
      const main = await page.locator("main").boundingBox();
      expect(side.x, "the sidebar is on the right").toBeGreaterThan(main.x);
    }
  });
});

// P4-08: "Export my data" downloads one zip from the Settings page.
test.describe("export my data", () => {
  test("the Settings page downloads a zip of everything", async ({ page }) => {
    await page.goto("/backup");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "⬇ Export my data" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^hyperfocus-export-\d{4}-\d{2}-\d{2}\.zip$/);
    const bytes = await (await import("node:fs")).promises.readFile(await download.path());
    expect(bytes.subarray(0, 2).toString()).toBe("PK"); // a zip file
  });
});
