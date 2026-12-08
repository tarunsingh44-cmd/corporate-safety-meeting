// Resolves database connection strings for scripts without keeping passwords in the source tree.
// Order: environment variable → .NET user-secrets of the API project → appsettings.json (legacy fallback).
//   kind 'admin' : owner/superuser connection for migrations, test databases and backups
//                  (CSM_DB_ADMIN_CONNECTION, or secret ConnectionStrings:AdminConnection)
//   kind 'app'   : the least-privileged login the API uses
//                  (ConnectionStrings__DefaultConnection, or secret ConnectionStrings:DefaultConnection)
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API');
const json = file => JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));

export function userSecretsFile() {
  const project = readFileSync(join(apiRoot, 'CorporateSafetyMeeting.API.csproj'), 'utf8');
  const id = project.match(/<UserSecretsId>([^<]+)<\/UserSecretsId>/)?.[1];
  if (!id) return null;
  const base = process.platform === 'win32' ? join(process.env.APPDATA ?? '', 'Microsoft', 'UserSecrets')
    : join(process.env.HOME ?? '', '.microsoft', 'usersecrets');
  return join(base, id, 'secrets.json');
}

export function readSecrets() {
  const file = userSecretsFile();
  return file && existsSync(file) ? json(file) : {};
}

export function connectionString(kind = 'admin') {
  const secrets = readSecrets();
  const settings = existsSync(join(apiRoot, 'appsettings.json')) ? json(join(apiRoot, 'appsettings.json')) : {};
  const legacy = settings.ConnectionStrings?.DefaultConnection;
  const value = kind === 'admin'
    ? process.env.CSM_DB_ADMIN_CONNECTION ?? secrets['ConnectionStrings:AdminConnection'] ?? legacy
    : process.env.ConnectionStrings__DefaultConnection ?? secrets['ConnectionStrings:DefaultConnection'] ?? legacy;
  if (!value) throw new Error(`No ${kind} database connection configured. Run "node scripts/setup-db-role.mjs" or set ${kind === 'admin' ? 'CSM_DB_ADMIN_CONNECTION' : 'ConnectionStrings__DefaultConnection'}.`);
  return value;
}

export function parseConnection(value) {
  return Object.fromEntries(value.split(';').filter(Boolean).map(part => {
    const i = part.indexOf('='); return [part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim()];
  }));
}
