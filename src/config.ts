import axios from "axios";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { dirname, join } from "path";

/**
 * Stored credentials, written by `trello setup`.
 *
 * Environment variables (including a `.env` file in the working directory) always
 * win; this file is the fallback so the CLI works from any directory once set up.
 */

export interface TrelloCredentials {
  apiKey: string;
  token: string;
}

export interface TrelloMember {
  id: string;
  username: string;
  fullName: string;
}

export function configDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME;
  return xdg ? join(xdg, "trello-cli") : join(homedir(), ".config", "trello-cli");
}

export function credentialsPath(): string {
  return join(configDir(), "credentials.json");
}

export function readStoredCredentials(): TrelloCredentials | null {
  const path = credentialsPath();
  if (!existsSync(path)) return null;

  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed?.apiKey === "string" && typeof parsed?.token === "string") {
      return { apiKey: parsed.apiKey, token: parsed.token };
    }
  } catch {
    // A corrupt file behaves like no file at all; `trello setup` rewrites it.
  }
  return null;
}

export function writeStoredCredentials(credentials: TrelloCredentials): string {
  const path = credentialsPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(credentials, null, 2)}\n`, { mode: 0o600 });
  // Tighten permissions even when the file already existed with looser ones.
  chmodSync(path, 0o600);
  return path;
}

/** Confirms the credentials work, returning the Trello member they belong to. */
export async function verifyCredentials(
  credentials: TrelloCredentials
): Promise<TrelloMember> {
  const response = await axios.get("https://api.trello.com/1/members/me", {
    params: {
      key: credentials.apiKey,
      token: credentials.token,
      fields: "id,username,fullName",
    },
    validateStatus: () => true,
  });

  if (response.status === 401) {
    throw new Error("Trello rejected the API key or token (401 Unauthorized).");
  }
  if (response.status !== 200) {
    throw new Error(`Trello returned HTTP ${response.status} while verifying credentials.`);
  }

  return response.data as TrelloMember;
}

export const API_KEY_URL = "https://trello.com/app-key";

export function tokenUrl(apiKey: string): string {
  const params = new URLSearchParams({
    expiration: "never",
    scope: "read,write",
    response_type: "token",
    name: "Trello CLI",
    key: apiKey,
  });
  return `https://trello.com/1/authorize?${params.toString()}`;
}
