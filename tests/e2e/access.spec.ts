import { expect, test } from "@playwright/test";

for (const width of [360, 390, 768, 1024, 1920]) {
  test(`inicio de sesión a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Inicia sesión" })).toBeVisible();
    await expect(page.getByLabel("Correo electrónico")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
    await expect(page.getByRole("heading", { name: "Recupera tu acceso" })).toBeVisible();
  });
}

test("las rutas y operaciones privadas requieren sesión", async ({ page, request }) => {
  for (const route of ["/", "/usuarios", "/configuracion", "/inventario/netflix", "/perfil", "/entregas", "/reportes", "/historial"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
  }
  for (const resource of ["cuentas", "dashboard/kpi", "usuarios", "exportaciones"]) {
    const result = await request.get(`/api/${resource}`);
    expect(result.status()).toBe(401);
    expect(result.headers()["cache-control"]).toBe("no-store");
  }
  expect((await request.post("/api/entregas", { data: {} })).status()).toBe(401);
  expect((await request.get("/api/tareas/revision")).status()).toBe(401);
});
