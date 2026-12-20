import { createHmac } from 'node:crypto';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
export function jwt(payload, secret = 'segredo-de-teste-com-mais-de-32-caracteres-ok') {
  const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...payload });
  return `${h}.${p}.${createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url')}`;
}
if (process.argv[2]) console.log(jwt({ role: process.argv[2], sub: process.argv[3] }));
