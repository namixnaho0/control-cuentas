import { expect, test, type Page } from "@playwright/test";

const enabled = process.env.E2E_SUPABASE_TEST === "1";
const admin = { email: process.env.E2E_ADMIN_EMAIL ?? "", password: process.env.E2E_ADMIN_PASSWORD ?? "" };
const operator = { email: process.env.E2E_OPERATOR_EMAIL ?? "", password: process.env.E2E_OPERATOR_PASSWORD ?? "" };
const login = async (page: Page, user: typeof admin) => {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(user.email);
  await page.getByLabel("Contraseña").fill(user.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
};

test.describe("Supabase de pruebas", () => {
  test.skip(!enabled, "Requiere un proyecto Supabase desechable y dos usuarios configurados.");
  test.describe.configure({ timeout: 60_000 });

  test("flujo administrador: alta, entrega, revelación y reemplazo", async ({ page, context }) => {
    await login(page, admin);
    const slug = `e2e-${Date.now()}`;
    const origin = new URL(page.url()).origin;
    const post = (path: string, data?: object) => context.request.post(`/api/${path}`, { headers: { origin }, data });
    const platform = await post("plataformas", { nombre: slug, slug, color: "#2852ce" });
    expect(platform.ok()).toBeTruthy();
    const { id } = await platform.json();
    const approve = async (quantity: number) => {
      const reserved = await post("revision/asignar", { plataforma_id: id, cantidad: quantity });
      expect(reserved.ok()).toBeTruthy();
      const lot = await reserved.json();
      const response = await context.request.get(`/api/revision/cuentas?lote_id=${lot}`);
      const { items } = await response.json();
      for (const item of items) expect((await post(`revision/${item.id}/resultado`, { lote_id: lot, resultado: "APROBADA" })).ok()).toBeTruthy();
    };
    for (const width of [360, 390, 768, 1024, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/dashboard");
      await expect(page.getByRole("heading", { name: "Resumen de inventario" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Stock total", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    const search = page.getByRole("searchbox", { name: "Buscar plataforma" });
    await search.fill("netflix");
    const netflix = page.locator(".platform-card").filter({ has: page.getByRole("heading", { name: "Netflix", exact: true }) });
    await expect(netflix).toBeVisible();
    await expect(netflix.locator("img")).toHaveJSProperty("complete", true);
    expect(await netflix.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Vista de lista" }).click();
    await expect(page.locator(".platform-grid")).toHaveAttribute("data-view", "list");
    await page.getByRole("button", { name: "Sin stock", exact: true }).click();
    await search.fill(slug);
    await expect(page.locator(".platform-card").getByRole("heading", { name: slug, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Con stock", exact: true }).click();
    await expect(page.getByText("No hay plataformas que coincidan con tu búsqueda.")).toBeVisible();
    const observer = await context.newPage();
    await observer.goto("/dashboard");
    const platformCard = observer.locator(".platform-card").filter({ has: observer.getByRole("heading", { name: slug, exact: true }) });
    await expect(platformCard.locator(".stock-line strong")).toHaveText("0");
    await page.goto(`/inventario/${slug}`);
    await page.getByRole("button", { name: "Agregar cuenta" }).click();
    await page.getByLabel("Correo electrónico").fill(`primera@${slug}.example`);
    await page.getByLabel("Contraseña", { exact: true }).fill("  fixture  ");
    await page.getByLabel("Proveedor (opcional)").fill("Proveedor E2E");
    await page.getByRole("button", { name: "Ver vista previa" }).click();
    await page.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(platformCard.locator(".stock-line strong")).toHaveText("0");
    expect((await post("cuentas/masiva", { plataforma_id: id, cuentas: [{ correo: `segunda@${slug}.example`, contrasena: "replace" }] })).ok()).toBeTruthy();
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/revision");
    await page.getByRole("button", { name: new RegExp(`${slug}.*Cola disponible`) }).click();
    const detail = page.getByRole("region", { name: `Revisión de ${slug}` });
    await expect(detail.getByRole("button", { name: "Revisar lote" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByText(`primera@${slug}.example`)).toHaveCount(0);
    await detail.getByRole("button", { name: "Revisar 1 cuenta" }).click();
    await expect(page).toHaveURL(/\/mis-lotes\?lote=/);
    await expect(page.getByText(`segunda@${slug}.example`, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: `Ver credenciales de primera@${slug}.example` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Revelar credenciales" }).click();
    await expect(page.locator(".secret-row pre")).toContainText("fixture");
    await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
    await page.getByRole("checkbox", { name: `Seleccionar primera@${slug}.example` }).check();
    await page.getByRole("button", { name: "Aprobar cuentas" }).click();
    await expect(page.locator(".lot-account-row").getByText("Aprobada", { exact: true })).toBeVisible();
    await page.goto(`/inventario/${slug}`);
    await expect(page.getByText(`primera@${slug}.example`)).toBeVisible();
    await expect(platformCard.locator(".stock-line strong")).toHaveText("1", { timeout: 15_000 });
    await approve(1);
    await page.getByRole("link", { name: "Entregar" }).click();
    await page.getByRole("button", { name: "Confirmar entrega" }).click();
    await expect(page).toHaveURL(/\/entregas\/[a-f0-9-]+$/);
    await page.getByRole("button", { name: "Revelar credenciales" }).click();
    await expect(page.locator(".secret-row pre")).toContainText("fixture");
    await page.goto(`/inventario/${slug}`);
    await page.locator("article").filter({ hasText: `primera@${slug}.example` }).getByRole("button", { name: "Ver cuenta" }).click();
    await page.getByRole("button", { name: "Reportar", exact: true }).click();
    await page.getByLabel("Motivo").fill("Incidencia de prueba");
    await page.getByRole("button", { name: "Registrar reporte" }).click();
    await expect(page.locator(".record").filter({ hasText: `primera@${slug}.example` }).getByText("Reportada", { exact: true })).toBeVisible();
    await page.goto("/reportes");
    await page.getByRole("link", { name: /Incidencia de prueba/ }).first().click();
    await page.getByRole("button", { name: "Reemplazar", exact: true }).click();
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await page.getByRole("button", { name: "Ver credenciales del reemplazo" }).click();
    await expect(page.getByText(new RegExp(`segunda@${slug}\\.example`))).toBeVisible();
    await expect(platformCard.locator(".stock-line strong")).toHaveText("0", { timeout: 15_000 });

    const csv = { name: "inventario.csv", mimeType: "text/csv", buffer: Buffer.from(`correo,pass\nsegunda@${slug}.example,duplicada\ncsv@${slug}.example,"  a,b  "\ninvalida,pass`) };
    const preview = await context.request.post("/api/importaciones", {
      headers: { origin }, multipart: { plataforma_id: id, archivo: csv },
    });
    expect(preview.ok()).toBeTruthy();
    const rows = await preview.json() as { correo: string; estado: string; anterior: { id: string } | null }[];
    expect(rows.map((row) => row.estado)).toEqual(["Renovación", "Válida", "Inválida"]);
    const decisiones = JSON.stringify(Object.fromEntries(rows.slice(0, 2).map((row) => [row.correo, { anterior_id: row.anterior?.id ?? null }])));
    const imported = await context.request.post("/api/importaciones", {
      headers: { origin }, multipart: { plataforma_id: id, archivo: csv, confirmar: "true", decisiones },
    });
    expect(imported.ok()).toBeTruthy();
    await approve(2);
    await expect(platformCard.locator(".stock-line strong")).toHaveText("1", { timeout: 15_000 });

    const platformUpdate = await context.request.patch(`/api/plataformas/${id}`, { headers: { origin }, data: { perfiles_por_cuenta: 3 } });
    expect(platformUpdate.ok()).toBeTruthy();
    await page.goto(`/entregas?nueva=1&plataforma=${id}`);
    await page.getByLabel("Tipo de entrega").selectOption("PERFIL");
    await expect(page.getByLabel("Cliente (opcional)")).toHaveCount(0);
    await page.getByRole("button", { name: "Confirmar entrega" }).click();
    await expect(page).toHaveURL(/\/entregas\/[a-f0-9-]+$/);
    await page.getByRole("button", { name: "Revelar credenciales" }).click();
    await expect(page.locator(".secret-row pre")).toContainText("Perfil 01");
    await expect(platformCard.locator(".stock-line strong")).toHaveText("0", { timeout: 15_000 });
    const secondProfile = await post("entregas", { plataforma_id: id, cantidad: 1, modalidad: "PERFIL", idempotency_key: crypto.randomUUID() });
    expect(secondProfile.ok()).toBeTruthy();
    const second = await secondProfile.json();
    const revealed = await post(`entregas/${second.id}/copiar`);
    expect((await revealed.json())[0]).toMatchObject({ correo: `csv@${slug}.example`, perfil: 2 });
    const ranking = await (await context.request.get("/api/dashboard/ranking?periodo=hoy")).json();
    expect(ranking.entregas.find((entry: { id: string }) => entry.id === second.usuario_id)).toMatchObject({
      total: 3, completas: 1, perfiles: 2,
    });
    expect((await post("cuentas/masiva", { plataforma_id: id, cuentas: [
      { correo: `paso1@${slug}.example`, contrasena: "first-pass" },
      { correo: `paso2@${slug}.example`, contrasena: "second-pass" },
    ] })).ok()).toBeTruthy();
    await page.goto("/revision");
    await page.getByRole("button", { name: new RegExp(`${slug}.*Cola disponible`) }).click();
    await page.getByRole("region", { name: `Revisión de ${slug}` }).getByRole("button", { name: "Revisar lote" }).click();
    await expect(page).toHaveURL(/\/mis-lotes\?lote=/);
    await page.getByRole("checkbox", { name: `Seleccionar paso1@${slug}.example` }).check();
    await page.getByRole("button", { name: "Aprobar cuentas" }).click();
    await expect(page.locator(".lot-account-row").filter({ hasText: `paso1@${slug}.example` }).getByText("Aprobada")).toBeVisible();
    await expect(page.locator(".lot-account-row").filter({ hasText: `paso2@${slug}.example` }).getByText("Pendiente")).toBeVisible();
    await page.getByRole("checkbox", { name: `Seleccionar paso2@${slug}.example` }).check();
    await page.getByRole("button", { name: "Reportar cuentas" }).click();
    await page.getByRole("dialog").getByLabel("Motivo").selectOption("CONTRASEÑA INCORRECTA");
    await page.getByRole("button", { name: "Enviar a reportes" }).click();
    await expect(page.locator(".lot-account-row").filter({ hasText: `paso2@${slug}.example` }).getByText("Reportada")).toBeVisible();
    await page.goto("/reportes");
    await page.getByRole("link", { name: new RegExp(`paso2@${slug}\\.example`) }).click();
    await page.getByRole("button", { name: "Reemplazar", exact: true }).click();
    await page.getByLabel("Correo nuevo").fill(`vigente@${slug}.example`);
    await page.getByLabel("Contraseña nueva").fill("replacement-test");
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await expect(page.getByText(`Correo vigente: vigente@${slug}.example`)).toBeVisible();
    await page.getByRole("button", { name: "Ver historial de la cuenta" }).click();
    await expect(page.getByRole("dialog").getByText(`Correo anterior: paso2@${slug}.example`)).toBeVisible();
  });

  test("operador sin permiso no consulta usuarios ni revela credenciales", async ({ page, context }) => {
    await login(page, operator);
    await page.goto("/usuarios");
    await expect(page).toHaveURL(/\/dashboard$/);
    expect((await context.request.get("/api/usuarios")).status()).toBe(403);
    expect((await context.request.get("/api/vencimientos")).status()).toBe(403);
    expect((await context.request.post("/api/entregas", { headers: { origin: "https://otro.example" }, data: {} })).status()).toBe(403);
    const response = await context.request.post("/api/cuentas/00000000-0000-4000-8000-000000000001/revelar", { headers: { origin: new URL(page.url()).origin } });
    expect(response.status()).toBe(403);
  });
});
