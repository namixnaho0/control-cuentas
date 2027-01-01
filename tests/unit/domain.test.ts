import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { vault } from "@/server/crypto/envelope";
import { parseText, previewRows } from "@/features/inventario/import";
import { mexicoBoundary } from "@/lib/utils/format";

describe("Credenciales", () => {
  it("conserva el valor, usa nonces distintos y lee versiones anteriores", () => {
    const old = randomBytes(32).toString("base64");
    const next = randomBytes(32).toString("base64");
    const value = "  contraseña:🔒  ";
    const original = vault(old);
    const encrypted = original.encrypt(value);
    expect(encrypted.split(".")[1]).not.toBe(original.encrypt(value).split(".")[1]);
    const rotated = vault(next, { v1: old }, "v2");
    expect(rotated.decrypt(encrypted)).toBe(value);
    expect(rotated.decrypt(rotated.encrypt(value))).toBe(value);
    const parts = encrypted.split(".");
    const tag = Buffer.from(parts[2], "base64url");
    tag[0] ^= 1;
    parts[2] = tag.toString("base64url");
    expect(() => original.decrypt(parts.join("."))).toThrow();
  });
});

it("delimita fechas en Ciudad de México con el desfase histórico correspondiente", () => {
  expect(mexicoBoundary("2022-07-15", false)).toBe("2022-07-15T00:00:00.000-05:00");
  expect(mexicoBoundary("2026-07-15", true)).toBe("2026-07-15T23:59:59.999-06:00");
});

describe("Carga masiva", () => {
  it("clasifica inválidas y duplicadas sin recortar contraseñas", () => {
    const input = parseText("Correo\tPass\r\n A@EXAMPLE.COM :  uno:dos  \nA@example.com\totra\nno-es-correo\nb@example.com\tpill");
    expect(input[1][1]).toBe("  uno:dos  ");
    expect(previewRows(input, ["b@example.com"]).map((row) => row.estado)).toEqual(["Válida", "Duplicada", "Inválida", "Duplicada"]);
    expect(parseText('correo,pass\r\na@example.com," a,b "', true)[1][1]).toBe(" a,b ");
  });
});
