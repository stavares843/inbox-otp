'use strict';

// A sign-in page that mails a one-time code or a magic link over SMTP, for the end-to-end tests.
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');

const SMTP_HOST = process.env.SMTP_HOST || '127.0.0.1';
const SMTP_PORT = Number(process.env.SMTP_PORT || 1025);

const codes = new Map();
const tokens = new Map();

const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Sign in</title></head>
<body>
  <h1>Sign in</h1>
  <form id="start">
    <label>Email <input id="email" name="email" type="email" required></label>
    <button id="send-code" type="submit" value="code">Email me a code</button>
    <button id="send-link" type="submit" value="link">Email me a link</button>
  </form>
  <form id="verify" hidden>
    <label>Code <input id="code" name="code" inputmode="numeric" autocomplete="one-time-code"></label>
    <button type="submit">Verify</button>
  </form>
  <p id="status" role="status"></p>
  <script>
    const status = (t) => (document.getElementById('status').textContent = t);
    const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    document.getElementById('start').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const kind = e.submitter.value;
      const res = await post(kind === 'code' ? '/send-code' : '/send-link', { email });
      if (!res.ok) return status('Error: ' + res.error);
      status(kind === 'code' ? 'Code sent' : 'Link sent');
      if (kind === 'code') document.getElementById('verify').hidden = false;
    });
    document.getElementById('verify').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await post('/verify', { email: document.getElementById('email').value, code: document.getElementById('code').value });
      status(res.ok ? 'Signed in as ' + res.email : 'Wrong code');
    });
  </script>
</body>
</html>`;

function smtpSend({ from, to, data }) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(SMTP_PORT, SMTP_HOST);
    const steps = [
      [220, () => 'EHLO localhost'],
      [250, () => `MAIL FROM:<${from}>`],
      [250, () => `RCPT TO:<${to}>`],
      [250, () => 'DATA'],
      [354, () => data.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..') + '\r\n.'],
      [250, () => 'QUIT'],
      [221, null],
    ];
    let buffer = '';
    socket.setEncoding('utf8');
    socket.setTimeout(10000, () => socket.destroy(new Error('SMTP timeout')));
    socket.on('error', reject);
    socket.on('data', (chunk) => {
      buffer += chunk;
      // A reply is complete at a line whose code is followed by a space.
      const lines = buffer.split('\r\n');
      const done = lines.find((l) => /^\d{3} /.test(l));
      if (!done) return;
      buffer = '';
      const [expected, next] = steps.shift();
      const code = Number(done.slice(0, 3));
      if (code !== expected) return socket.destroy(new Error(`SMTP: expected ${expected}, got ${done}`));
      if (next) socket.write(next() + '\r\n');
      else {
        socket.end();
        resolve();
      }
    });
  });
}

function message({ to, subject, text, html }) {
  const boundary = 'b-' + crypto.randomBytes(8).toString('hex');
  // Quoted-printable with soft breaks at 76 columns, never inside an =XX escape.
  const qp = (s) =>
    Buffer.from(s, 'utf8')
      .toString('binary')
      .split('\n')
      .map((line) => {
        let out = '';
        let len = 0;
        for (const c of line) {
          const code = c.charCodeAt(0);
          const t = c === '=' || code > 126 ? '=' + code.toString(16).toUpperCase().padStart(2, '0') : c;
          if (len + t.length > 75) {
            out += '=\r\n';
            len = 0;
          }
          out += t;
          len += t.length;
        }
        return out;
      })
      .join('\r\n');
  return [
    'From: Sign-in Demo <no-reply@site.test>',
    `To: ${to}`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@site.test>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    qp(text),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    qp(html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

function readJson(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'content-type': type, ...headers });
  res.end(body);
}

function start(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const json = (status, body) => send(res, status, 'application/json', JSON.stringify(body));
    try {
      if (url.pathname === '/health') return send(res, 200, 'text/plain', 'ok');
      if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE);
      if (url.pathname === '/send-code' && req.method === 'POST') {
        const { email } = await readJson(req);
        const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
        codes.set(email, code);
        const spaced = code.slice(0, 3) + ' ' + code.slice(3);
        await smtpSend({
          from: 'no-reply@site.test',
          to: email,
          data: message({
            to: email,
            subject: 'Your sign-in code',
            text: `Your sign-in code is ${spaced}.\n\nIt expires in 10 minutes. Order #${crypto.randomInt(100000, 999999)} is unrelated.\n(c) ${new Date().getFullYear()} Demo`,
            html: `<p>Your sign-in code:</p><p style="font-size:28px;letter-spacing:4px"><b>${spaced}</b></p><p>It expires in 10 minutes.</p><p>&copy; ${new Date().getFullYear()} Demo</p>`,
          }),
        });
        return json(200, { ok: true });
      }
      if (url.pathname === '/send-link' && req.method === 'POST') {
        const { email } = await readJson(req);
        const token = crypto.randomBytes(16).toString('hex');
        tokens.set(token, email);
        const target = `${url.origin}/magic?token=${token}&email=${encodeURIComponent(email)}`;
        const tracked = `${url.origin}/track/click?u=${encodeURIComponent(target)}`;
        await smtpSend({
          from: 'no-reply@site.test',
          to: email,
          data: message({
            to: email,
            subject: 'Your sign-in link',
            text: `Sign in: ${tracked}\n\nUnsubscribe: ${url.origin}/unsubscribe`,
            html: `<p><a href="${url.origin}/">Demo</a></p><p><a href="${tracked.replace(/&/g, '&amp;')}">Sign in to Demo</a></p><p><a href="${url.origin}/unsubscribe">Unsubscribe</a></p>`,
          }),
        });
        return json(200, { ok: true });
      }
      if (url.pathname === '/verify' && req.method === 'POST') {
        const { email, code } = await readJson(req);
        const ok = !!code && codes.get(email) === code;
        if (ok) codes.delete(email);
        return json(200, { ok, email });
      }
      if (url.pathname === '/track/click') return send(res, 302, 'text/plain', '', { location: url.searchParams.get('u') || '/' });
      if (url.pathname === '/magic') {
        const email = tokens.get(url.searchParams.get('token'));
        tokens.delete(url.searchParams.get('token'));
        return send(res, email ? 200 : 403, 'text/html; charset=utf-8', email ? `<h1>Signed in as ${email}</h1>` : '<h1>Link expired</h1>');
      }
      return send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      return json(502, { ok: false, error: String(e && e.message) });
    }
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

module.exports = { start };

if (require.main === module) {
  const port = Number(process.env.PORT || 4320);
  start(port).then(() => console.log(`site on http://127.0.0.1:${port}, SMTP to ${SMTP_HOST}:${SMTP_PORT}`));
}
