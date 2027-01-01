import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function vault(current: string, previous: Record<string, string> = {}, version = "v1") {
  const key = (id: string) => {
    const encoded = id === version ? current : previous[id];
    const bytes = Buffer.from(encoded ?? "", "base64");
    if (bytes.length !== 32) throw new Error("Clave de cifrado inválida");
    return bytes;
  };
  return {
    encrypt(password: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key(version), nonce);
      cipher.setAAD(Buffer.from(version));
      const payload = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
      return [version, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), payload.toString("base64url")].join(".");
    },
    decrypt(envelope: string) {
      const [id, nonce, tag, payload, ...extra] = envelope.split(".");
      if (!id || !nonce || !tag || !payload || extra.length) throw new Error("Formato de cifrado inválido");
      const decipher = createDecipheriv("aes-256-gcm", key(id), Buffer.from(nonce, "base64url"), { authTagLength: 16 });
      decipher.setAAD(Buffer.from(id));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(payload, "base64url")), decipher.final()]).toString("utf8");
    },
  };
}
