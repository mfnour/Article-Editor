import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';

const username = process.argv[2]?.trim();
if (!username || !/^[a-zA-Z0-9_-]{3,40}$/.test(username)) {
  console.error('نام کاربری باید ۳ تا ۴۰ نویسه انگلیسی، عدد، _ یا - باشد.');
  process.exit(1);
}
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
if (password.length < 8) { console.error('رمز باید دست‌کم ۸ نویسه باشد.'); process.exit(1); }
const users = JSON.parse(readFileSync('users', 'utf8'));
if (users.some(user => user.username === username)) { console.error('این کاربر وجود دارد.'); process.exit(1); }
const salt = randomBytes(16);
users.push({ username, limits: {dailyTokenLimit:60000,dailyMessageLimit:100}, salt: salt.toString('hex'), hash: scryptSync(password, salt, 64).toString('hex') });
writeFileSync('users', JSON.stringify(users, null, 2) + '\n', { mode: 0o600 });
console.log(`کاربر ${username} ثبت شد.`);
