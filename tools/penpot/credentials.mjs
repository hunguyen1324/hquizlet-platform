import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const envFile = new URL("../../.env", import.meta.url);
let local = {};
try {
  local = parseEnv(readFileSync(envFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

export const EMAIL = (process.env.PENPOT_EMAIL ?? local.PENPOT_EMAIL ?? "").trim();
export const PASSWORD = process.env.PENPOT_PASSWORD ?? local.PENPOT_PASSWORD ?? "";

export function checkLogin(cmd, body) {
  if (cmd === "login-with-password" && (!body.email?.trim() || !body.password)) {
    throw new Error("Điền PENPOT_EMAIL và PENPOT_PASSWORD trong .env trước khi kết nối Penpot.");
  }
}
