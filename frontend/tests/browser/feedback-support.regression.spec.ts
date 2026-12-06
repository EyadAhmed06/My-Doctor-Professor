import { expect, test, type Page } from "@playwright/test";
const id = "a342a31d-a672-4bd0-a215-f2a8ca06f581",
  uid = "5d9e416a-8872-4f3b-8cf9-de5a684e7dab";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG9kAAAAASUVORK5CYII=",
  "base64",
);
const cors = {
  "access-control-allow-origin": "http://127.0.0.1:3001",
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "authorization,content-type,x-support-key",
  "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
};
function ticket(channel = "FEEDBACK") {
  return {
    id,
    owner_id: uid,
    owner_name: "Test Student",
    owner_email: "student@example.test",
    channel,
    category: channel === "SUPPORT" ? "PAYMENT_ACCESS" : null,
    impact: channel === "SUPPORT" ? "BLOCKED" : null,
    title:
      channel === "SUPPORT"
        ? "Cannot access my paid course"
        : "Clearer lecture selection",
    kind: "IMPROVEMENT",
    area: "UI_UX",
    description: "Please make the week selection clearer on a small phone.",
    steps: null,
    expected: null,
    reference: null,
    source_path: "/bundles",
    context: {},
    status: "OPEN",
    assigned_to: null as string | null,
    resolution_confirmed_at: null,
    version: 1,
    created_at: "2026-12-06T10:00:00Z",
    updated_at: "2026-12-06T10:00:00Z",
    preview: "Please make the week selection clearer.",
    unread: true,
    reply_count: 0,
    attachment_count: 0,
    attachments: [] as unknown[],
    messages: [] as unknown[],
    has_more: false,
  };
}
async function mock(
  page: Page,
  role: "STUDENT" | "SYSTEM_ADMIN" | null,
  initial?: ReturnType<typeof ticket>,
) {
  let detailReads = 0;
  let current = initial,
    key = "";
  const captured: string[] = [];
  const user = {
    id: uid,
    full_name: "Test Student",
    email: "student@example.test",
    role,
    status: "ACTIVE",
    emailVerified: true,
  };
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!["fetch", "xhr"].includes(req.resourceType())) return route.fallback();
    if (!new URL(req.url()).pathname.startsWith("/api/v1/"))
      return route.fallback();
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, ""),
      method = req.method();
    const send = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: cors,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (method === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    if (path === "/auth/refresh")
      return role
        ? send({ access_token: "feedback-test-token", user })
        : send({ message: "Signed out" }, 401);
    if (path === "/auth/me")
      return role ? send(user) : send({ message: "Signed out" }, 401);
    if (path.endsWith("/attachments/file-1"))
      return route.fulfill({
        status: 200,
        headers: cors,
        contentType: "image/png",
        body: png,
      });
    if (method === "POST" && ["/feedback", "/support/public"].includes(path)) {
      captured.push(req.postData() || "");
      current = ticket(path === "/support/public" ? "SUPPORT" : "FEEDBACK");
      if (path === "/support/public") {
        key = req.headers()["x-support-key"];
        Object.assign(current, { owner_id: null });
      }
      if ((req.postData() || "").includes("screen.png"))
        current.attachments = [
          {
            id: "file-1",
            filename: "screen.png",
            size: png.length,
            mime_type: "image/png",
            uploaded_by: uid,
          },
        ];
      return send(current, 201);
    }
    if (path === "/feedback" && method === "GET")
      return send({
        data: current ? [current] : [],
        total: current ? 1 : 0,
        total_pages: current ? 1 : 0,
        page: 1,
        summary: {
          total: current ? 1 : 0,
          open: current ? 1 : 0,
          needs_info: 0,
          resolved: 0,
        },
      });
    if (
      path.startsWith("/support/public/") &&
      key &&
      req.headers()["x-support-key"] !== key
    )
      return send({ message: "Support case not found" }, 404);
    if (path.endsWith(`/${id}/messages`) && method === "POST" && current) {
      current.messages.push({
        id: "message-1",
        author_id: role ? uid : null,
        author_role: role || "GUEST",
        kind: "COMMENT",
        body: "Here is more information about the problem.",
        version: 1,
        created_at: "2026-12-06T11:00:00Z",
        attachments: [],
      });
      current.reply_count++;
      return send(current, 201);
    }
    if (path.endsWith(`/${id}/assignment`) && current) {
      Object.assign(current, {
        assigned_to: JSON.parse(req.postData() || "{}").assigned_to,
        version: current.version + 1,
      });
      return send(current);
    }
    if (path.endsWith(`/${id}/status`) && current) {
      Object.assign(current, {
        status: JSON.parse(req.postData() || "{}").status,
        version: current.version + 1,
      });
      return send(current);
    }
    if (path.endsWith(`/${id}`) && method === "GET" && current) {
      detailReads++;
      return send(current);
    }
    return send({ data: [], unread_count: 0 });
  });
  return { captured, getDetailReads: () => detailReads };
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBeTruthy();
}
test("student submits private feedback with a screenshot and follows replies", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("mdp-theme", "light"));
  const api = await mock(page, "STUDENT");
  await page.goto("/feedback?from=%2Fbundles");
  await page
    .getByRole("button", { name: "Share feedback", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "What would you like to share?" }),
  ).toBeFocused();
  await page.getByRole("radio", { name: "A new idea", exact: true }).check();
  await page
    .getByLabel("Give it a clear title")
    .fill("Clearer lecture selection");
  await page
    .getByLabel("Tell us what happened or what you would change")
    .fill("Please make the week selection clearer on a small phone.");
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "screen.png", mimeType: "image/png", buffer: png });
  await noOverflow(page);
  await page
    .getByRole("button", { name: "Send feedback", exact: true })
    .click();
  await expect(page.getByRole("article")).toContainText(
    "Clearer lecture selection",
  );
  expect(api.captured[0]).toContain("screen.png");
  expect(api.captured[0]).toContain("IDEA");
  await page
    .getByLabel("Write a reply")
    .fill("Here is more information about the problem.");
  const beforeRefresh = api.getDetailReads();
  await page
    .getByRole("article")
    .getByRole("button", { name: "Refresh", exact: true })
    .click();
  await expect.poll(api.getDetailReads).toBeGreaterThan(beforeRefresh);
  await expect(page.getByLabel("Write a reply")).toHaveValue(
    "Here is more information about the problem.",
  );
  await page.getByRole("button", { name: "Send reply", exact: true }).click();
  await expect(page.getByRole("article")).toContainText(
    "Here is more information about the problem.",
  );
  await noOverflow(page);
});
test("signed-out students reopen support with a code without browser credential storage", async ({
  page,
}) => {
  await mock(page, null);
  await page.goto("/forgot-password");
  await page
    .getByRole("link", {
      name: "Still having trouble? Contact support without signing in.",
    })
    .click();
  await expect(page).toHaveURL(/\/support\?topic=PASSWORD_RECOVERY/);
  await page
    .getByRole("button", { name: "New support request", exact: true })
    .click();
  await expect(
    page.getByRole("radio", { name: "Password recovery is not working" }),
  ).toBeChecked();
  await page.getByLabel("Your name").fill("Test Student");
  await page.getByLabel("Contact email").fill("student@example.test");
  await page
    .getByLabel("Give it a clear title")
    .fill("Cannot recover my account");
  await page
    .getByLabel("Tell us what happened or what you would change")
    .fill("The recovery email has not arrived after several attempts.");
  await page
    .getByRole("button", { name: "Send support request", exact: true })
    .click();
  const code = await page
    .getByRole("textbox", { name: "Private tracking code" })
    .inputValue();
  expect(code).toMatch(/^[\da-f-]{36}\.[\w-]{43}$/i);
  expect(page.url()).not.toContain(code);
  await expect(page.getByRole("article")).toBeVisible();
  expect(
    await page.evaluate(() => Object.values(sessionStorage)),
  ).not.toContain(code);
  expect(await page.evaluate(() => Object.values(localStorage))).not.toContain(
    code,
  );
  await page.reload();
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Private tracking code" }).fill(code);
  await page
    .getByRole("button", { name: "Open conversation", exact: true })
    .click();
  await expect(page.getByRole("article")).toBeVisible();
  await noOverflow(page);
});
test("admins take ownership and resolve blocked access cases separately from ideas", async ({
  page,
}) => {
  await mock(page, "SYSTEM_ADMIN", ticket("SUPPORT"));
  await page.goto("/admin/feedback");
  await page
    .getByRole("button", { name: /Cannot access my paid course/ })
    .click();
  await page.getByRole("button", { name: "Take ownership" }).click();
  await expect(page.getByRole("article")).toContainText("Assigned to you");
  await page.getByLabel("Current status").selectOption("RESOLVED");
  await page.getByRole("button", { name: "Apply status" }).click();
  await expect(
    page.getByRole("article").locator(".feedback-thread-header"),
  ).toContainText("Resolved");
  await noOverflow(page);
});

// A support notification can open in the shared feedback route; the return link
// must also reset the channel when Next preserves the current page component.
test("student can return from a support notification to feedback and ideas", async ({
  page,
}) => {
  await mock(page, "STUDENT", ticket("SUPPORT"));
  await page.goto(`/feedback?request=${id}`);
  await expect(page.getByRole("article")).toContainText(
    "Cannot access my paid course",
  );
  await page.getByRole("link", { name: /Feedback & ideas/ }).click();
  await expect(
    page.getByRole("heading", { name: "Your voice, a better study space." }),
  ).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Share feedback", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "What would you like to share?" }),
  ).toBeFocused();
});
