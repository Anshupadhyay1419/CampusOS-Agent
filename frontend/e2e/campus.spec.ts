import { expect, test, type Page } from "@playwright/test";

const password = process.env.CAMPUS_E2E_PASSWORD;

async function login(page: Page, username: string) {
  if (!password) throw new Error("CAMPUS_E2E_PASSWORD is required.");
  const result = await page.request.post("/api/v1/auth/login", {
    data: { email: `${username}@campusos.example`, password },
  });
  expect(result.ok()).toBeTruthy();
  await page.goto("/campus");
}

test("student reports a chair, staff repair it, and the student confirms", async ({ browser, page: student, baseURL }) => {
  const staff = await browser.newPage({ baseURL });
  const stranger = await browser.newPage({ baseURL });
  try {
    await login(student, "student");
    await expect(student.getByRole("heading", { name: "Student workspace" })).toBeVisible();
    await student.getByLabel("Issue type").selectOption("furniture-damage");
    await student.getByLabel("Campus location").selectOption({
      label: "Demo Hostel / Demo Floor 1 / Demo Room 101",
    });
    const description = `Broken chair in the hostel ${crypto.randomUUID()}`;
    await student.getByLabel("What happened?").fill(description);
    await student.getByRole("button", { name: "Submit report" }).click();
    await expect(student.getByRole("status").getByText("Report submitted.", { exact: true })).toBeVisible();

    const studentWorkspace = (await (await student.request.get("/api/v1/campus")).json())[0];
    const endpoint = `/api/v1/campus/${studentWorkspace.campus_id}/incidents`;
    const ticket = (await (await student.request.get(endpoint)).json())
      .find((item: { description: string }) => item.description === description);
    expect(ticket).toBeTruthy();

    await login(stranger, "south-student");
    expect((await stranger.request.get(`${endpoint}/${ticket.id}`)).status()).toBe(404);

    await login(staff, "facilities");
    await expect(staff.getByRole("heading", { name: "Department workspace" })).toBeVisible();
    // Refreshing the list uses the same real queue API. Locate the newly created record by its detail.
    const queue = staff.getByRole("region", { name: "Campus incident queue" });
    const staffTickets = await (await staff.request.get(endpoint)).json();
    const queueIndex = staffTickets.findIndex((item: { id: string }) => item.id === ticket.id);
    expect(queueIndex).toBeGreaterThanOrEqual(0);
    const incidentButtons = queue.getByRole("button", { name: /Furniture damage/ });
    const targetIndex = staffTickets.slice(0, queueIndex).filter(
      (item: { category: string }) => item.category === "furniture-damage",
    ).length;
    await incidentButtons.nth(targetIndex).click();
    await expect(staff.getByText(description, { exact: true })).toBeVisible();
    await staff.getByRole("button", { name: "Acknowledge work order" }).click();
    await staff.getByRole("button", { name: "Start work" }).click();
    await staff.getByLabel("Work or verification notes").fill("Seat replaced and fasteners checked.");
    await staff.getByRole("button", { name: "Request verification" }).click();
    await expect(staff.getByRole("article", { name: "Incident details" }).getByText("awaiting verification", { exact: true })).toBeVisible();

    await student.reload();
    await expect(student.getByText(description, { exact: true })).toBeVisible();
    await student.getByText(/Campus updates/).click();
    await student.getByRole("link", { name: "propose completion · awaiting verification" }).first().click();
    await expect(student).toHaveURL(/incident=/);
    await student.getByRole("button", { name: "Mark all read" }).click();
    await expect(student.getByText("Campus updates (0 unread shown)")).toBeVisible();
    await student.getByRole("button", { name: "Confirm repair" }).click();
    await expect(student.getByRole("article", { name: "Incident details" }).getByText("resolved", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([staff.close(), stranger.close()]);
  }
});
