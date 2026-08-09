import { google } from 'googleapis';
import http from 'http';
import url from 'url';

const clientId = '487463082641-dn1e0teru7qq6idlqh0t6at148de3435.apps.googleusercontent.com';
const clientSecret = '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';
const redirectUri = 'http://localhost:3000'; // Match the domain in the credentials JSON exactly

const oauth2Client = new google.auth.OAuth2(
  clientId,
  clientSecret,
  redirectUri
);

const scopes = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/tasks'
];

const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: scopes,
  prompt: 'consent'
});

console.log('Click this link to authorize:');
console.log(authUrl);
console.log('\nWaiting for authorization callback on port 3000...');

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/?code=')) {
      const q = url.parse(req.url, true).query;
      const { tokens } = await oauth2Client.getToken(q.code);
      console.log('\nSUCCESS! Here is your Refresh Token:\n');
      console.log(tokens.refresh_token);
      console.log('\n');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<h1>Success!</h1><p>You can close this tab. The refresh token has been printed in the terminal.</p>');
      server.close();
      process.exit(0);
    }
  } catch (e) {
    console.error(e);
    res.end('Error occurred.');
  }
});

server.listen(3000, '127.0.0.1');
