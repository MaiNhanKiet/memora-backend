#!/usr/bin/env node
// Creates the first Admin of an empty MEMORA database. Every other account is made by an Admin through the API.
// It refuses to run when an Admin exists.
//
//   IAM_DATABASE_URL=... FIRST_ADMIN_PASSWORD=... \
//     node scripts/data/create-first-admin.mjs --email=admin@example.com --name="Nguyễn Văn A"
//
// Both values come from the environment only; this script reads no .env file and prints neither.
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { argon2id } from 'hash-wasm';
import pg from 'pg';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STRONG = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/];
const MIN_LENGTH = 12;

/** Same settings as `PasswordHasher` of IAM. */
const hash = (password) =>
  argon2id({
    password,
    salt: randomBytes(16),
    parallelism: 1,
    iterations: 2,
    memorySize: 19_456,
    hashLength: 32,
    outputType: 'encoded',
  });

async function main() {
  const { values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' } },
  });
  const email = values.email?.trim().toLowerCase() ?? '';
  const name = values.name?.trim() ?? '';
  const password = process.env.FIRST_ADMIN_PASSWORD ?? '';
  if (!EMAIL.test(email)) throw new Error('Cần --email là một email đúng');
  if (name === '' || name.length > 150)
    throw new Error('Cần --name, tối đa 150 ký tự');
  if (
    password.length < MIN_LENGTH ||
    !STRONG.every((rule) => rule.test(password))
  ) {
    throw new Error(
      `Cần FIRST_ADMIN_PASSWORD từ ${MIN_LENGTH} ký tự, có chữ thường, chữ hoa, số và ký tự đặc biệt`,
    );
  }
  if (!process.env.IAM_DATABASE_URL) throw new Error('Cần IAM_DATABASE_URL');
  const passwordHash = await hash(password);

  const client = new pg.Client({
    connectionString: process.env.IAM_DATABASE_URL,
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    // Two runs at once would both see no Admin.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('memora.iam.first-admin'))",
    );
    const role = (
      await client.query("SELECT id FROM iam.roles WHERE code = 'ADMIN'")
    ).rows[0];
    if (!role)
      throw new Error(
        'Chưa có vai trò ADMIN, chạy npm run prisma:iam:seed trước',
      );
    const admins = await client.query(
      'SELECT 1 FROM iam.user_roles WHERE role_id = $1 LIMIT 1',
      [role.id],
    );
    if (admins.rowCount > 0)
      throw new Error(
        'Đã có Admin, không tạo thêm. Tạo tài khoản khác ở trang quản lý người dùng',
      );
    const user = (
      await client.query(
        `INSERT INTO iam.users (full_name, account_type, email, password_hash, email_verified_at)
         VALUES ($1, 'REGISTERED', $2, $3, now()) RETURNING id`,
        [name, email, passwordHash],
      )
    ).rows[0];
    await client.query(
      'INSERT INTO iam.user_roles (user_id, role_id) VALUES ($1, $2)',
      [user.id, role.id],
    );
    await client.query('COMMIT');
    console.log(`Đã tạo Admin ${email}`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(
    error.code === '23505' ? 'Email này đã có tài khoản' : error.message,
  );
  process.exitCode = 1;
});
