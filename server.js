require('dotenv').config();
const express = require('express');
const session = require('express-session');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

let WebcastPushConnection = null;
try {
  WebcastPushConnection = require('tiktok-live-connector').WebcastPushConnection;
} catch (e) {
  console.warn('tiktok-live-connector no disponible aún:', e.message);
}

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.set('trust proxy', 1);
app.use(express.json());

const sessionParser = session({
  secret: process.env.SESSION_SECRET || 'stream_dashboard_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
});

app.use(sessionParser);
app.use(express.static(path.join(__dirname, 'public')));

// URLs construidas por partes para evitar recortes
const H_PROT = 'https' + '://';
const TW_ID_HOST = ['id', 'twitch', 'tv'].join('.');
const TW_API_HOST = ['api', 'twitch', 'tv'].join('.');
const GOOG_ACC_HOST = ['accounts', 'google', 'com'].join('.');
const GOOG_OAUTH_HOST = ['oauth2', 'googleapis', 'com'].join('.');
const GOOG_API_HOST = ['www', 'googleapis', 'com'].join('.');
const CDN_HOST = ['static-cdn', 'jtvnw', 'net'].join('.');

const TWITCH_AUTH_URL = `${H_PROT}${TW_ID_HOST}/oauth2`;
const TWITCH_HELIX_URL = `${H_PROT}${TW_API_HOST}/helix`;
const TWITCH_SUB_URL = `${TWITCH_HELIX_URL}/eventsub/subscriptions`;
const GOOGLE_AUTH_URL = `${H_PROT}${GOOG_ACC_HOST}/o/oauth2/v2/auth`;
const GOOGLE_TOKEN_URL = `${H_PROT}${GOOG_OAUTH_HOST}/token`;
const YT_BASE_URL = `${H_PROT}${GOOG_API_HOST}/youtube/v3`;
const YT_SCOPE = `${H_PROT}${GOOG_API_HOST}/auth/youtube.force-ssl`;
const EMOTE_CDN = `${H_PROT}${CDN_HOST}/emoticons/v2`;

function getBaseUrl(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.trim().replace(/\/$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

function getTwitchHeaders(twitchSession) {
  return {
    'Client-ID': (process.env.TWITCH_CLIENT_ID || '').trim(),
    'Authorization': `Bearer ${twitchSession.accessToken}`,
    'Content-Type': 'application/json'
  };
}
// Verificación de dominio/URL de TikTok Developers + Términos y Privacidad
app.get('/tiktokGPN5BHNhwlxuOa62jjsuNzDlOJZz5KxW.txt', (req, res) => {
  res.type('text/plain').send('tiktok-developers-site-verification=GPN5BHNhwlxuOa62jjsuNzDlOJZz5KxW');
});
app.get('/tiktok-developers-site-verification=GPN5BHNhwlxuOa62jjsuNzDlOJZz5KxW.txt', (req, res) => {
  res.type('text/plain').send('tiktok-developers-site-verification=GPN5BHNhwlxuOa62jjsuNzDlOJZz5KxW');
});
app.get('/terms', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Terms of Service - Stream Deck Pro</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0a0a0f; color: #e4e4e7; line-height: 1.65; max-width: 820px; margin: 40px auto; padding: 24px; }
    h1, h2 { color: #c084fc; }
    .card { background: #14141d; border: 1px solid rgba(168,85,247,0.3); border-radius: 14px; padding: 28px; }
    a { color: #25F4EE; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Terms of Service — Stream Deck Pro</h1>
    <p><strong>Last Updated:</strong> December 25, 2026</p>
    <p>Welcome to <strong>Stream Deck Pro</strong> ("the Service"), accessible at <code>https://onrender.com</code>. By accessing or using our multistream dashboard, you agree to be bound by these Terms of Service.</p>
    <h2>1. Description of Service</h2>
    <p>Stream Deck Pro provides live content creators with a unified browser-based dashboard to view real-time chat messages, alerts, and stream activity across supported platforms including Twitch, YouTube, Kick, and TikTok.</p>
    <h2>2. User Accounts and Third-Party Authorization</h2>
    <p>To connect your streaming accounts, you authenticate directly through official OAuth2 authorization flows provided by each platform (such as TikTok Login Kit). You remain responsible for maintaining the security of your third-party accounts and complying with each platform's respective terms and community guidelines.</p>
    <h2>3. Acceptable Use</h2>
    <p>You agree not to misuse the Service, attempt unauthorized access to other users' sessions, or use the dashboard for automated spam, harassment, or unlawful activities.</p>
    <h2>4. Intellectual Property</h2>
    <p>All trademarks, logos, and brand names (including Twitch, YouTube, Kick, and TikTok) belong to their respective owners. Stream Deck Pro is an independent creator tool.</p>
    <h2>5. Disclaimer and Limitation of Liability</h2>
    <p>The Service is provided "as is" without warranties of any kind. We are not liable for temporary interruptions caused by third-party streaming APIs or network outages.</p>
    <h2>6. Contact</h2>
    <p>For support or legal inquiries, please visit <a href="/">Stream Deck Pro Home</a> or review our <a href="/privacy">Privacy Policy</a>.</p>
  </div>
</body>
</html>`);
});

app.get('/privacy', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Privacy Policy - Stream Deck Pro</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0a0a0f; color: #e4e4e7; line-height: 1.65; max-width: 820px; margin: 40px auto; padding: 24px; }
    h1, h2 { color: #c084fc; }
    .card { background: #14141d; border: 1px solid rgba(168,85,247,0.3); border-radius: 14px; padding: 28px; }
    a { color: #25F4EE; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Privacy Policy — Stream Deck Pro</h1>
    <p><strong>Last Updated:</strong> December 25, 2026</p>
    <p>This Privacy Policy explains how <strong>Stream Deck Pro</strong> collects, uses, and protects your information when you use our web application at <code>https://onrender.com</code>.</p>
    <h2>1. Information We Collect</h2>
    <p>When you sign in via official OAuth2 providers (including TikTok Login Kit with the <code>user.info.basic</code> scope), we receive only basic public profile data authorized by you, such as your user ID, username/display name, and profile avatar URL.</p>
    <h2>2. How We Use Your Information</h2>
    <p>We use your authorized session data strictly to display your profile identity on your private multistream dashboard and connect to your live stream chat and event feeds in real time. We never sell, rent, or trade your personal information to third parties.</p>
    <h2>3. Data Storage and Security</h2>
    <p>Authentication tokens are stored exclusively in encrypted server-side HTTP-only sessions used to maintain your active dashboard connection. All traffic is encrypted via HTTPS.</p>
    <h2>4. Data Retention and Revocation</h2>
    <p>You may log out at any time using the "Salir" (Log Out) button on the dashboard, which immediately destroys your active session. You can also revoke Stream Deck Pro's access at any time from your TikTok, Twitch, YouTube, or Kick account security settings.</p>
    <h2>4b. Google & YouTube API Services Disclosure</h2>
    <p>Stream Deck Pro's use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://google.com" target="_blank">Google API Services User Data Policy</a>, including the Limited Use requirements. We only access YouTube Live Chat and broadcast metadata while you actively use the dashboard.</p>
    <h2>5. Contact Us</h2>
    <p>If you have questions about this Privacy Policy or data deletion, return to <a href="/">Stream Deck Pro</a> or read our <a href="/terms">Terms of Service</a>.</p>
  </div>
</body>
</html>`);
});

app.get('/tiktokrsRcWgGONp9Rd1gI4lBI0P7cs4nTw7bm.txt', (req, res) => {
  res.type('text/plain').send('tiktok-developers-site-verification=GPN5BHNhwlxuOa62jjsuNzDlOJZz5KxW');
});
app.get('/googlec47f0b91894ceb20.html', (req, res) => {
  res.type('text/html').send('google-site-verification: googlec47f0b91894ceb20.html');
});


// ==========================================
// 0. RUTAS DE INICIO DE SESIÓN (OAUTH2)
// ==========================================
app.get('/api/me', (req, res) => {
  const tw = req.session.twitch || null;
  const yt = req.session.youtube || null;
  const kk = req.session.kick || null;
  const tt = req.session.tiktok || null;
  res.json({
    authenticated: !!(tw || yt || kk || tt),
    twitch: tw ? { id: tw.id, login: tw.login, displayName: tw.displayName, avatar: tw.avatar } : null,
    youtube: yt ? { id: yt.id, title: yt.title, avatar: yt.avatar, connected: !!yt.liveChatId } : null,
    kick: kk ? { id: kk.id, slug: kk.slug, username: kk.username, avatar: kk.avatar } : null,
    tiktok: tt ? { id: tt.id, username: tt.username, displayName: tt.displayName, avatar: tt.avatar } : null
  });
});

app.get('/auth/twitch', (req, res) => {
  const clientId = (process.env.TWITCH_CLIENT_ID || '').trim();
  if (!clientId) return res.status(500).send('Falta configurar TWITCH_CLIENT_ID en Render.');

  const redirectUri = `${getBaseUrl(req)}/auth/twitch/callback`;
  const scopes = [
    'chat:read',
    'chat:edit',
    'user:write:chat',
    'user:read:emotes',
    'user:read:follows',
    'moderator:read:followers',
    'bits:read',
    'channel:read:redemptions',
    'channel:manage:raids',
    'moderator:manage:chat_messages',
    'moderator:manage:banned_users',
    'channel:manage:broadcast'
  ].join(' ');


  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes
  });
  res.redirect(`${TWITCH_AUTH_URL}/authorize?${params.toString()}`);
});

app.get('/auth/twitch/callback', async (req, res) => {
  const { code, error, error_description } = req.query;
  if (error || !code) {
    return res.redirect(`/?auth_error=${encodeURIComponent(error_description || error || 'twitch_denied')}`);
  }

  try {
    const clientId = (process.env.TWITCH_CLIENT_ID || '').trim();
    const clientSecret = (process.env.TWITCH_CLIENT_SECRET || '').trim();
    const redirectUri = `${getBaseUrl(req)}/auth/twitch/callback`;

    const tokenRes = await fetch(`${TWITCH_AUTH_URL}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      return res.redirect(`/?auth_error=${encodeURIComponent(tokenData.message || 'twitch_token_error')}`);
    }

    const userRes = await fetch(`${TWITCH_HELIX_URL}/users`, {
      headers: {
        'Client-ID': clientId,
        'Authorization': `Bearer ${tokenData.access_token}`
      }
    });
    const userData = await userRes.json();
    const user = userData.data?.[0];

    if (user) {
      req.session.twitch = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        id: user.id,
        login: user.login,
        displayName: user.display_name,
        avatar: user.profile_image_url
      };
    }
    res.redirect('/');
  } catch (err) {
    res.redirect('/?auth_error=twitch_server_error');
  }
});

app.get('/auth/google', (req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  if (!clientId) return res.status(500).send('Falta configurar GOOGLE_CLIENT_ID en Render.');

  const redirectUri = `${getBaseUrl(req)}/auth/google/callback`;
  const ytFullScope = `${H_PROT}${GOOG_API_HOST}/auth/youtube`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `${YT_SCOPE} ${ytFullScope}`,
    access_type: 'offline',
    prompt: 'consent'
  });
  res.redirect(`${GOOGLE_AUTH_URL}?${params.toString()}`);
});

app.get('/auth/google/callback', async (req, res) => {
  const { code, error } = req.query;
  if (error || !code) {
    return res.redirect(`/?auth_error=${encodeURIComponent(error || 'google_denied')}`);
  }

  try {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    const redirectUri = `${getBaseUrl(req)}/auth/google/callback`;

    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      return res.redirect('/?auth_error=google_token_error');
    }

    const chRes = await fetch(`${YT_BASE_URL}/channels?part=snippet&mine=true`, {
      headers: { 'Authorization': `Bearer ${tokenData.access_token}` }
    });
    const chData = await chRes.json();
    const channel = chData.items?.[0];

    req.session.youtube = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      id: channel?.id || 'yt_user',
      title: channel?.snippet?.title || 'Canal YouTube',
      avatar: channel?.snippet?.thumbnails?.default?.url || '',
      liveChatId: null
    };
    res.redirect('/');
  } catch (err) {
    res.redirect('/?auth_error=google_server_error');
  }
});

app.post('/auth/logout', (req, res) => {
  const { platform } = req.body;
  if (platform === 'twitch') delete req.session.twitch;
  else if (platform === 'youtube') delete req.session.youtube;
  else req.session.destroy(() => {});
  res.json({ ok: true });
});
// ==========================================
// AUTENTICACIÓN UNIVERSAL KICK (OAUTH2 + PKCE + CHAT)
// ==========================================
const crypto = require('crypto');

app.get('/auth/kick', (req, res) => {
  const clientId = (process.env.KICK_CLIENT_ID || '').trim();
  if (!clientId) return res.status(500).send('Falta configurar KICK_CLIENT_ID en Render.');

  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');

  req.session.kickOAuth = { verifier, state };
  const redirectUri = `${getBaseUrl(req)}/auth/kick/callback`;
  const kickAuthBase = ['https:/', 'id' + '.' + 'kick.com', 'oauth', 'authorize'].join('/');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'user:read channel:read channel:write chat:write events:subscribe',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state
  });
  res.redirect(`${kickAuthBase}?${params.toString()}`);
});

app.get('/auth/kick/callback', async (req, res) => {
  const { code, error } = req.query;
  const saved = req.session.kickOAuth;
  if (error || !code || !saved) {
    return res.redirect(`/?auth_error=${encodeURIComponent(error || 'kick_denied')}`);
  }

  try {
    const clientId = (process.env.KICK_CLIENT_ID || '').trim();
    const clientSecret = (process.env.KICK_CLIENT_SECRET || '').trim();
    const redirectUri = `${getBaseUrl(req)}/auth/kick/callback`;
    const kickTokenUrl = ['https:/', 'id' + '.' + 'kick.com', 'oauth', 'token'].join('/');

    const tokenRes = await fetch(kickTokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code_verifier: saved.verifier,
        code
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      return res.redirect('/?auth_error=kick_token_error');
    }

    const kickApiBase = ['https:/', 'api' + '.' + 'kick.com', 'public', 'v1'].join('/');
    const userRes = await fetch(`${kickApiBase}/users`, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const userData = await userRes.json();
    const u = (userData.data || [])[0] || {};

    req.session.kick = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      id: u.user_id || 'kick_user',
      username: u.name || 'Usuario Kick',
      slug: (u.name || '').toLowerCase(),
      avatar: u.profile_picture || ''
    };
    delete req.session.kickOAuth;
    res.redirect('/');
  } catch (err) {
    res.redirect('/?auth_error=kick_server_error');
  }
});
// Suscribir eventos en vivo de Kick (chat, follows, subs) para el usuario conectado
app.post('/api/kick/connect', async (req, res) => {
  const kk = req.session.kick;
  if (!kk || !kk.accessToken) {
    return res.status(401).json({ error: 'Primero vincula tu cuenta de Kick.' });
  }

  try {
    const kickApiBase = ['https:/', 'api' + '.' + 'kick.com', 'public', 'v1'].join('/');
    const eventsToSubscribe = [
      { name: 'chat.message.sent', version: 1 },
      { name: 'channel.followed', version: 1 },
      { name: 'channel.subscription.new', version: 1 },
      { name: 'channel.subscription.renewal', version: 1 },
      { name: 'channel.subscription.gifts', version: 1 }
    ];

    const subRes = await fetch(`${kickApiBase}/events/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kk.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        broadcaster_user_id: Number(kk.id),
        events: eventsToSubscribe,
        method: 'webhook'
      })
    });

    const subData = await subRes.json().catch(() => ({}));
    if (!subRes.ok) {
      return res.status(subRes.status).json({
        error: subData.message || 'Kick rechazó la suscripción (revisa Enable Webhooks en Kick Developers).'
      });
    }

    res.json({ ok: true, username: kk.username });
  } catch (err) {
    res.status(500).json({ error: 'Error de red al suscribir eventos de Kick.' });
  }
});

app.post('/webhooks/kick', express.json(), (req, res) => {
  const eventType = req.headers['kick-event-type'] || '';
  const payload = req.body || {};
  const broadcasterId = String(payload.broadcaster?.user_id || '');
  const userKey = broadcasterId ? `kk_${broadcasterId}` : null;

  const emitKick = (msg) => {
    if (userKey) sendToUserClients(userKey, msg);
  };

  if (eventType === 'chat.message.sent') {
    const sender = payload.sender?.username || 'UsuarioKick';
    const text = payload.content || '';
    const color = payload.sender?.identity?.color || '#53FC18';
    const rawBadges = payload.sender?.identity?.badges || [];
    const kkBadges = rawBadges.map(b => (b.type || b.text || '').toLowerCase()).filter(Boolean);
    if (String(payload.sender?.user_id || '') === broadcasterId && !kkBadges.includes('broadcaster')) {
      kkBadges.unshift('broadcaster');
    }
     const senderId = String(payload.sender?.user_id || '');
 const msgId = String(payload.message_id || '');
 emitKick({ type: 'chat', platform: 'kick', user: sender, text, color, badges: kkBadges, userId: senderId, messageId: msgId });
  } else if (eventType === 'channel.followed') {
    const follower = payload.follower?.username || 'Nuevo seguidor';
    emitKick({ type: 'activity', platform: 'kick', title: 'Nuevo Follow en Kick', detail: `${follower} te siguió` });
  } else if (eventType === 'channel.subscription.new' || eventType === 'channel.subscription.renewal') {
    const subUser = payload.subscriber?.username || 'Suscriptor';
    emitKick({ type: 'activity', platform: 'kick', title: 'Nueva Sub en Kick', detail: `${subUser} se suscribió` });
  } else if (eventType === 'channel.subscription.gifts') {
    const gifter = payload.gifter?.username || 'Alguien';
    const count = (payload.giftees || []).length || 1;
    emitKick({ type: 'activity', platform: 'kick', title: 'Subs Regaladas en Kick', detail: `${gifter} regaló ${count} subs` });
  }
  res.sendStatus(200);
});

// ==========================================
// AUTENTICACIÓN UNIVERSAL TIKTOK (LOGIN KIT + LIVE CONNECTOR)
// ==========================================
const activeTikTokConnections = new Map();

app.get('/auth/tiktok', (req, res) => {
  const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();
  if (!clientKey) return res.status(500).send('Falta configurar TIKTOK_CLIENT_KEY en Render.');

  const csrfState = crypto.randomBytes(16).toString('hex');
  req.session.tiktokState = csrfState;
  const redirectUri = `${getBaseUrl(req)}/auth/tiktok/callback`;
  const ttAuthBase = ['https:/', 'tiktok.com', 'v2', 'auth', 'authorize'].join('/') + '/';

  const params = new URLSearchParams({
    client_key: clientKey,
    scope: 'user.info.basic',
    response_type: 'code',
    redirect_uri: redirectUri,
    state: csrfState
  });
  res.redirect(`${ttAuthBase}?${params.toString()}`);
});

app.get('/auth/tiktok/callback', async (req, res) => {
  const { code, error, error_description } = req.query;
  if (error || !code) {
    return res.redirect(`/?auth_error=${encodeURIComponent(error_description || error || 'tiktok_denied')}`);
  }

  try {
    const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();
    const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || '').trim();
    const redirectUri = `${getBaseUrl(req)}/auth/tiktok/callback`;
    const ttTokenUrl = ['https:/', 'open' + '.' + 'tiktokapis.com', 'v2', 'oauth', 'token'].join('/') + '/';

    const tokenRes = await fetch(ttTokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cache-Control': 'no-cache'
      },
      body: new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      const detail = tokenData.error_description || tokenData.message || tokenData.error || 'tiktok_token_error';
      return res.redirect(`/?auth_error=${encodeURIComponent(detail)}`);
    }

    const ttUserUrl = ['https:/', 'open' + '.' + 'tiktokapis.com', 'v2', 'user', 'info'].join('/') + '/?fields=open_id,display_name,avatar_url,username';
    const userRes = await fetch(ttUserUrl, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const userJson = await userRes.json();
    const u = userJson.data?.user || {};

    req.session.tiktok = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      id: u.open_id || 'tt_user',
      username: (u.username || u.display_name || '').replace(/^@/, ''),
      displayName: u.display_name || u.username || 'Usuario TikTok',
      avatar: u.avatar_url || ''
    };
    res.redirect('/');
  } catch (err) {
    res.redirect(`/?auth_error=${encodeURIComponent(err.message || 'tiktok_server_error')}`);
  }
});


// Conectar lectura de Chat y Regalos en vivo de TikTok por @usuario
app.post('/api/tiktok/connect', async (req, res) => {
  if (!WebcastPushConnection) {
    return res.status(500).json({ error: 'Librería de TikTok Live no instalada en el servidor.' });
  }
  const rawUser = (req.body.username || req.session.tiktok?.username || '').trim().replace(/^@/, '');
  if (!rawUser) {
    return res.status(400).json({ error: 'Escribe tu @usuario de TikTok.' });
  }

  const userKey = req.session.twitch
    ? `tw_${req.session.twitch.id}`
    : req.session.youtube
      ? `yt_${req.session.youtube.id}`
      : req.session.kick
        ? `kk_${req.session.kick.id}`
        : `tt_${req.session.tiktok?.id || rawUser}`;

  if (activeTikTokConnections.has(userKey)) {
    try { activeTikTokConnections.get(userKey).disconnect(); } catch (e) {}
    activeTikTokConnections.delete(userKey);
  }

  const tiktokLive = new WebcastPushConnection(rawUser);

  try {
    await tiktokLive.connect();
    activeTikTokConnections.set(userKey, tiktokLive);

    sendToUserClients(userKey, {
      type: 'activity',
      platform: 'tiktok',
      title: 'TikTok Live Conectado',
      detail: `Leyendo chat y regalos de @${rawUser}`
    });

     tiktokLive.on('chat', (data) => {
      const ttBadges = [];
      if ((data.uniqueId || '').toLowerCase() === rawUser.toLowerCase()) ttBadges.push('broadcaster');
      if (data.isModerator) ttBadges.push('moderator');
      if (data.isSubscriber || data.followRole === 2) ttBadges.push('subscriber');
      if (data.topGifterRank && data.topGifterRank <= 3) ttBadges.push('gifter');
      sendToUserClients(userKey, {
        type: 'chat',
        platform: 'tiktok',
        user: data.nickname || data.uniqueId || 'ViewerTikTok',
        color: '#25F4EE',
        text: data.comment || '',
        badges: ttBadges
      });
    });


    tiktokLive.on('gift', (data) => {
      if (data.giftType === 1 && !data.repeatEnd) return;
      const count = data.repeatCount || 1;
      const diamonds = (data.diamondCount || 0) * count;
      sendToUserClients(userKey, {
        type: 'activity',
        platform: 'tiktok',
        title: `Regalo TikTok (${diamonds} 💎)`,
        detail: `${data.nickname || data.uniqueId} envió ${count}x ${data.giftName}`
      });
    });

    tiktokLive.on('follow', (data) => {
      sendToUserClients(userKey, {
        type: 'activity',
        platform: 'tiktok',
        title: 'Nuevo Follow en TikTok',
        detail: `${data.nickname || data.uniqueId} te siguió`
      });
    });
 tiktokLive.on('roomUser', (data) => {
   if (data.viewerCount !== undefined) {
     sendToUserClients(userKey, { type: 'tt_viewers', count: Number(data.viewerCount) });
   }
 });

    tiktokLive.on('disconnected', () => {
      activeTikTokConnections.delete(userKey);
    });

    res.json({ ok: true, username: rawUser });
} catch (err) {
  res.status(404).json({ error: `No se pudo conectar a @${rawUser} ¿está transmitiendo en vivo ahora?` });
}
});

// ==========================================
// 1. ENDPOINT: INSIGNIAS / EMBLEMAS DE TWITCH
// ==========================================
app.get('/api/badges', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.json({ badges: {} });

  try {
    const headers = getTwitchHeaders(tw);
    const broadcasterId = tw.id;

    const [globalRes, channelRes] = await Promise.all([
      fetch(`${TWITCH_HELIX_URL}/chat/badges/global`, { headers }),
      fetch(`${TWITCH_HELIX_URL}/chat/badges?broadcaster_id=${broadcasterId}`, { headers })
    ]);

    const globalData = await globalRes.json();
    const channelData = await channelRes.json();
    const badgeMap = {};

    (globalData.data || []).forEach(set => {
      badgeMap[set.set_id] = {};
      (set.versions || []).forEach(v => {
        badgeMap[set.set_id][v.id] = {
          url: v.image_url_2x || v.image_url_1x,
          title: v.title || set.set_id
        };
      });
    });

    (channelData.data || []).forEach(set => {
      if (!badgeMap[set.set_id]) badgeMap[set.set_id] = {};
      (set.versions || []).forEach(v => {
        badgeMap[set.set_id][v.id] = {
          url: v.image_url_2x || v.image_url_1x,
          title: v.title || set.set_id
        };
      });
    });

    res.json({ badges: badgeMap });
  } catch (err) {
    res.status(500).json({ badges: {}, error: err.message });
  }
});

// ==========================================
// 2. WEBSOCKET POR USUARIO Y EVENTSUB TWITCH
// ==========================================
const activeTwitchSockets = new Map();

function sendToUserClients(userKey, payload) {
  const data = JSON.stringify(payload);
  wss.clients.forEach(client => {
    if (
      client.readyState === WebSocket.OPEN &&
      (client.userKey === userKey || (Array.isArray(client.userKeys) && client.userKeys.includes(userKey)))
    ) {
      client.send(data);
    }
  });
}


function connectTwitchEventSub(twitchSession) {
  const broadcasterId = twitchSession.id;
  if (activeTwitchSockets.has(broadcasterId)) return;

  const twitchWs = new WebSocket('wss://eventsub.wss.twitch.tv/ws');
  activeTwitchSockets.set(broadcasterId, twitchWs);

  twitchWs.on('message', async (raw) => {
    const msg = JSON.parse(raw);
    const messageType = msg.metadata?.message_type;

    if (messageType === 'session_welcome') {
      const sessionId = msg.payload.session.id;

      const subscriptions = [
        {
          type: 'channel.follow',
          version: '2',
          condition: { broadcaster_user_id: broadcasterId, moderator_user_id: broadcasterId }
        },
        {
          type: 'channel.cheer',
          version: '1',
          condition: { broadcaster_user_id: broadcasterId }
        },
        {
          type: 'channel.raid',
          version: '1',
          condition: { to_broadcaster_user_id: broadcasterId }
        },
        {
          type: 'channel.channel_points_custom_reward_redemption.add',
          version: '1',
          condition: { broadcaster_user_id: broadcasterId }
        }
      ];

      for (const sub of subscriptions) {
        await fetch(TWITCH_SUB_URL, {
          method: 'POST',
          headers: getTwitchHeaders(twitchSession),
          body: JSON.stringify({
            type: sub.type,
            version: sub.version,
            condition: sub.condition,
            transport: { method: 'websocket', session_id: sessionId }
          })
        }).catch(() => {});
      }
    }

    if (messageType === 'notification') {
      const subType = msg.metadata.subscription_type;
      const ev = msg.payload.event;
      const userKey = `tw_${broadcasterId}`;

      if (subType === 'channel.follow') {
        sendToUserClients(userKey, {
          type: 'activity',
          platform: 'twitch',
          title: 'Nuevo Follow',
          detail: `${ev.user_name} te ha seguido`
        });
      } else if (subType === 'channel.cheer') {
        const user = ev.is_anonymous ? 'Anónimo' : ev.user_name;
        sendToUserClients(userKey, {
          type: 'activity',
          platform: 'twitch',
          title: `¡${ev.bits} Bits!`,
          detail: `${user}: ${ev.message || 'Envió bits'}`
        });
      } else if (subType === 'channel.raid') {
        sendToUserClients(userKey, {
          type: 'activity',
          platform: 'twitch',
          title: '¡Raid Entrante!',
          detail: `${ev.from_broadcaster_user_name} llegó con ${ev.viewers} viewers`
        });
      } else if (subType === 'channel.channel_points_custom_reward_redemption.add') {
        const extra = ev.user_input ? `: "${ev.user_input}"` : '';
        sendToUserClients(userKey, {
          type: 'activity',
          platform: 'twitch',
          title: `Canje: ${ev.reward.title}`,
          detail: `${ev.user_name} canjeó (${ev.reward.cost} pts)${extra}`
        });
      }
    }
  });

  twitchWs.on('close', () => activeTwitchSockets.delete(broadcasterId));
  twitchWs.on('error', () => activeTwitchSockets.delete(broadcasterId));
}

wss.on('connection', (ws, req) => {
  sessionParser(req, {}, () => {
    const tw = req.session?.twitch;
    const yt = req.session?.youtube;
    const kk = req.session?.kick;
    const tt = req.session?.tiktok;

    ws.userKeys = [];
    if (tw) {
      ws.userKey = `tw_${tw.id}`;
      ws.userKeys.push(`tw_${tw.id}`);
      connectTwitchEventSub(tw);
    }
    if (yt) {
      if (!ws.userKey) ws.userKey = `yt_${yt.id}`;
      ws.userKeys.push(`yt_${yt.id}`);
    }
    if (kk) {
      if (!ws.userKey) ws.userKey = `kk_${kk.id}`;
      ws.userKeys.push(`kk_${kk.id}`);
    }
    if (tt) {
      if (!ws.userKey) ws.userKey = `tt_${tt.id}`;
      ws.userKeys.push(`tt_${tt.id}`);
    }
  });
});

// ==========================================
// 3. ENDPOINTS: INICIAR, FORZAR Y CANCELAR RAID
// ==========================================
// ==========================================
// BUSCADOR DE CANALES PARA RAID (AUTOCOMPLETADO)
// ==========================================
app.get('/api/twitch/user-by-id', async (req, res) => {
  const id = String(req.query.id || '').trim();
  const tw = req.session.twitch;
  if (!id || !tw) return res.json({ name: '', avatar: '' });
  try {
    const r = await fetch(`${TWITCH_HELIX_URL}/users?id=${encodeURIComponent(id)}`, {
      headers: getTwitchHeaders(tw)
    });
    const d = await r.json();
    const u = d.data?.[0];
    res.json({
      name: u?.display_name || u?.login || '',
      avatar: u?.profile_image_url || ''
    });
  } catch (e) {
    res.json({ name: '', avatar: '' });
  }
});

app.get('/api/raid/search', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.json({ channels: [] });

  const q = (req.query.q || '').trim();
  const headers = getTwitchHeaders(tw);

  try {
    // Si no ha escrito nada, mostrar canales que sigue y están en vivo
    if (!q) {
   const folRes = await fetch(`${TWITCH_HELIX_URL}/streams/followed?user_id=${tw.id}&first=20`, { headers });
      if (!folRes.ok) return res.json({ channels: [] });
      const folData = await folRes.json();
      const ids = (folData.data || []).map(s => `id=${s.user_id}`).join('&');
      let avatars = {};
      if (ids) {
        const uRes = await fetch(`${TWITCH_HELIX_URL}/users?${ids}`, { headers });
        const uData = await uRes.json();
        (uData.data || []).forEach(u => { avatars[u.id] = u.profile_image_url; });
      }
      const channels = (folData.data || []).map(s => ({
        login: s.user_login,
        displayName: s.user_name,
        avatar: avatars[s.user_id] || '',
        isLive: true,
        game: s.game_name || 'En vivo',
        viewers: s.viewer_count
      }));
      return res.json({ channels });
    }

    // Si escribió letras, buscar canales en Twitch (pidiendo más resultados para priorizar los LIVE)
    const searchRes = await fetch(`${TWITCH_HELIX_URL}/search/channels?query=${encodeURIComponent(q)}&first=15`, { headers });
    const searchData = await searchRes.json();
    const channels = (searchData.data || [])
      .map(c => ({
        login: c.broadcaster_login,
        displayName: c.display_name,
        avatar: c.thumbnail_url || '',
        isLive: !!c.is_live,
        game: c.game_name || ''
      }))
      .sort((a, b) => Number(b.isLive) - Number(a.isLive))
      .slice(0, 6);
    res.json({ channels });
  } catch (err) {
    res.json({ channels: [] });
  }
});
// ==========================================
// ESTADO, DURACIÓN Y ESPECTADORES EN VIVO (4 PLATAFORMAS)
// ==========================================
app.get('/api/stream/status', async (req, res) => {
  const tw = req.session.twitch;
  const yt = req.session.youtube;
  const kk = req.session.kick;
  let startedAt = null;
  let platform = null;
  let title = '';
  let gameName = '';

  const viewers = {
    twitch: null,
    youtube: null,
    kick: null,
    tiktok: null
  };

  try {
    // 1. Twitch
    if (tw) {
      const headers = getTwitchHeaders(tw);
      const [sRes, cRes] = await Promise.all([
        fetch(`${TWITCH_HELIX_URL}/streams?user_id=${tw.id}`, { headers }),
        fetch(`${TWITCH_HELIX_URL}/channels?broadcaster_id=${tw.id}`, { headers })
      ]);
      const sData = await sRes.json().catch(() => ({}));
      const cData = await cRes.json().catch(() => ({}));
      if (cData.data && cData.data[0]) {
        title = cData.data[0].title || '';
        gameName = cData.data[0].game_name || '';
      }
      if (sData.data && sData.data[0]) {
        startedAt = sData.data[0].started_at;
        platform = 'twitch';
        viewers.twitch = Number(sData.data[0].viewer_count ?? 0);
      }
    }

    // 2. YouTube
    if (yt && yt.accessToken) {
      const ytBase = ['https:/', 'googleapis.com', 'youtube', 'v3'].join('/');
      const bRes = await fetch(`${ytBase}/liveBroadcasts?part=snippet,status&broadcastStatus=active&broadcastType=all`, {
        headers: { Authorization: `Bearer ${yt.accessToken}` }
      });
      if (bRes.ok) {
        const bData = await bRes.json().catch(() => ({}));
        const active = (bData.items || [])[0];
        if (active) {
          if (!startedAt && active.snippet?.actualStartTime) {
            startedAt = active.snippet.actualStartTime;
            platform = 'youtube';
          }
          if (!title) title = active.snippet?.title || '';

          const vRes = await fetch(`${ytBase}/videos?part=liveStreamingDetails&id=${active.id}`, {
            headers: { Authorization: `Bearer ${yt.accessToken}` }
          });
          if (vRes.ok) {
            const vData = await vRes.json().catch(() => ({}));
            const concurrent = vData.items?.[0]?.liveStreamingDetails?.concurrentViewers;
            viewers.youtube = concurrent !== undefined ? Number(concurrent) : 0;
          }
        }
      }
    }

    // 3. Kick
    if (kk && kk.accessToken) {
      try {
        const kickApiBase = ['https:/', 'api' + '.' + 'kick.com', 'public', 'v1'].join('/');
        const kRes = await fetch(`${kickApiBase}/channels?broadcaster_user_id=${Number(kk.id)}`, {
          headers: { Authorization: `Bearer ${kk.accessToken}` }
        });
        if (kRes.ok) {
          const kData = await kRes.json().catch(() => ({}));
          const ch = (kData.data || [])[0];
          if (ch && ch.stream?.is_live) {
            viewers.kick = Number(ch.stream.viewer_count ?? 0);
            if (!startedAt && ch.stream.start_time) {
              startedAt = ch.stream.start_time;
              platform = 'kick';
            }
          }
        }
      } catch (e) {}
    }

    // 4. TikTok Live (si hay conexión activa)
    const userKey = tw ? `tw_${tw.id}` : yt ? `yt_${yt.id}` : kk ? `kk_${kk.id}` : `tt_${req.session.tiktok?.id || ''}`;
    const ttConn = activeTikTokConnections.get(userKey);
    if (ttConn && ttConn.roomInfo) {
      const count = ttConn.roomInfo?.user_count ?? ttConn.roomInfo?.data?.user_count;
      if (count !== undefined) viewers.tiktok = Number(count);
    }

    res.json({ isLive: !!startedAt, startedAt, platform, title, gameName, viewers });
  } catch (err) {
    res.json({ isLive: false, startedAt: null, title, gameName, viewers });
  }
});

// ==========================================
// BUSCADOR DE CATEGORÍAS / JUEGOS EN TWITCH
// ==========================================
app.get('/api/stream/games', async (req, res) => {
  const tw = req.session.twitch;
  const q = (req.query.q || '').trim();
  if (!tw || !q) return res.json({ games: [] });

  try {
    const r = await fetch(`${TWITCH_HELIX_URL}/search/categories?query=${encodeURIComponent(q)}&first=6`, {
      headers: getTwitchHeaders(tw)
    });
    const d = await r.json();
    const games = (d.data || []).map(g => ({
      id: g.id,
      name: g.name,
      boxArt: (g.box_art_url || '').replace('{width}', '52').replace('{height}', '72')
    }));
    res.json({ games });
  } catch (err) {
    res.json({ games: [] });
  }
});

// ==========================================
// ACTUALIZAR TÍTULO Y CATEGORÍA (TWITCH Y YOUTUBE)
// ==========================================
app.post('/api/stream/update', async (req, res) => {
  const { title, gameId, gameName, updateTwitch, updateYouTube, updateKick } = req.body || {};
  const tw = req.session.twitch;
  const yt = req.session.youtube;
  const kk = req.session.kick;
  const results = [];

  try {
    if (updateTwitch && tw) {
      const body = {};
      if (title && title.trim()) body.title = title.trim();
      if (gameId) body.game_id = gameId;
      const r = await fetch(`${TWITCH_HELIX_URL}/channels?broadcaster_id=${tw.id}`, {
        method: 'PATCH',
        headers: getTwitchHeaders(tw),
        body: JSON.stringify(body)
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        return res.status(r.status).json({ error: err.message || 'Error en Twitch (cierra sesión y vuelve a entrar para dar permisos).' });
      }
      results.push('Twitch');
    }

    if (updateYouTube && yt && yt.accessToken && title && title.trim()) {
      const ytBase = ['https:/', 'googleapis.com', 'youtube', 'v3'].join('/');
      const listRes = await fetch(`${ytBase}/liveBroadcasts?part=snippet&broadcastStatus=all&maxResults=5`, {
        headers: { Authorization: `Bearer ${yt.accessToken}` }
      });
      const listData = await listRes.json();
      const targetBroadcast = (listData.items || []).find(b => b.status?.lifeCycleStatus === 'live' || b.status?.lifeCycleStatus === 'ready' || b.status?.lifeCycleStatus === 'created') || (listData.items || [])[0];
      if (!targetBroadcast) {
        return res.status(404).json({ error: 'No se encontró una transmisión activa o programada en YouTube.' });
      }
      const updRes = await fetch(`${ytBase}/liveBroadcasts?part=snippet`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${yt.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          id: targetBroadcast.id,
          snippet: {
            title: title.trim(),
            scheduledStartTime: targetBroadcast.snippet.scheduledStartTime
          }
        })
      });
      if (!updRes.ok) {
        const err = await updRes.json().catch(() => ({}));
        return res.status(updRes.status).json({ error: err.error?.message || 'Error al actualizar YouTube (vuelve a vincular YouTube).' });
      }
      results.push('YouTube');
    }

    if (updateKick && kk && kk.accessToken) {
      const kickApiBase = ['https:/', 'api' + '.' + 'kick.com', 'public', 'v1'].join('/');
      const kkBody = {};
      if (title && title.trim()) kkBody.stream_title = title.trim();

      if (gameName && gameName.trim()) {
        try {
          const catRes = await fetch(`${kickApiBase}/categories?q=${encodeURIComponent(gameName.trim())}`, {
            headers: { Authorization: `Bearer ${kk.accessToken}` }
          });
          if (catRes.ok) {
            const catData = await catRes.json();
            const firstCat = (catData.data || [])[0];
            if (firstCat?.id) kkBody.category_id = Number(firstCat.id);
          }
        } catch (e) {}
      }

      if (Object.keys(kkBody).length > 0) {
        const kkUpd = await fetch(`${kickApiBase}/channels`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${kk.accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(kkBody)
        });
        if (!kkUpd.ok) {
          const err = await kkUpd.json().catch(() => ({}));
          return res.status(kkUpd.status).json({ error: err.message || 'Error en Kick (pulsa Salir y vuelve a entrar con Kick para renovar permisos).' });
        }
        results.push('Kick');
      }
    }

    res.json({ ok: true, updated: results });
  } catch (err) {
    res.status(500).json({ error: 'Error interno al actualizar el stream.' });
  }
});
app.post('/api/raid', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.status(401).json({ error: 'Inicia sesión con Twitch primero.' });

  try {
    const targetUsername = (req.body.target || '').trim().toLowerCase();
    if (!targetUsername) {
      return res.status(400).json({ error: 'Escribe el nombre del canal destino.' });
    }

    const headers = getTwitchHeaders(tw);
    const userRes = await fetch(`${TWITCH_HELIX_URL}/users?login=${encodeURIComponent(targetUsername)}`, { headers });
    const userData = await userRes.json();

    if (!userData.data || userData.data.length === 0) {
      return res.status(404).json({ error: `No se encontró el canal "${targetUsername}".` });
    }

    const toBroadcasterId = userData.data[0].id;
    const displayName = userData.data[0].display_name;

    const raidUrl = `${TWITCH_HELIX_URL}/raids?from_broadcaster_id=${tw.id}&to_broadcaster_id=${toBroadcasterId}`;
    const raidRes = await fetch(raidUrl, { method: 'POST', headers });
    const raidData = await raidRes.json();

    if (!raidRes.ok) {
      return res.status(raidRes.status).json({ error: raidData.message || 'No se pudo iniciar la raid (¿estás en vivo?).' });
    }

    sendToUserClients(`tw_${tw.id}`, {
      type: 'activity',
      platform: 'twitch',
      title: 'Raid Iniciada',
      detail: `Enviando raid hacia ${displayName} (cuenta regresiva de 90s)`
    });

    res.json({ ok: true, target: displayName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/raid/now', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.status(401).json({ error: 'Inicia sesión con Twitch primero.' });

  try {
    const targetUsername = (req.body.target || '').trim().toLowerCase();
    if (!targetUsername) {
      return res.status(400).json({ error: 'No se encontró el canal destino.' });
    }

    const headers = getTwitchHeaders(tw);
    const userRes = await fetch(`${TWITCH_HELIX_URL}/users?login=${encodeURIComponent(targetUsername)}`, { headers });
    const userData = await userRes.json();
    const toBroadcasterId = userData.data?.[0]?.id;

    if (!toBroadcasterId) {
      return res.status(404).json({ error: 'Canal destino no encontrado.' });
    }

    const raidUrl = `${TWITCH_HELIX_URL}/raids?from_broadcaster_id=${tw.id}&to_broadcaster_id=${toBroadcasterId}`;
    const raidRes = await fetch(raidUrl, { method: 'POST', headers });
    const raidData = await raidRes.json();

    if (!raidRes.ok) {
      return res.status(raidRes.status).json({ error: raidData.message || 'No se pudo ejecutar la raid ahora.' });
    }

    sendToUserClients(`tw_${tw.id}`, {
      type: 'activity',
      platform: 'twitch',
      title: '¡Raid Ejecutada!',
      detail: `Enviando espectadores a ${targetUsername} ahora mismo`
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/raid', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.status(401).json({ error: 'Inicia sesión con Twitch primero.' });

  try {
    const headers = {
      'Client-ID': (process.env.TWITCH_CLIENT_ID || '').trim(),
      'Authorization': `Bearer ${tw.accessToken}`
    };

    const unraidUrl = `${TWITCH_HELIX_URL}/raids?broadcaster_id=${tw.id}`;
    const unraidRes = await fetch(unraidUrl, { method: 'DELETE', headers });

    if (!unraidRes.ok) {
      const errData = await unraidRes.json().catch(() => ({}));
      return res.status(unraidRes.status).json({ error: errData.message || 'No hay una raid activa para cancelar.' });
    }

    sendToUserClients(`tw_${tw.id}`, {
      type: 'activity',
      platform: 'twitch',
      title: 'Raid Cancelada',
      detail: 'Se detuvo el envío de la raid'
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. YOUTUBE LIVE CHAT POLLER (CON OAUTH DE USUARIO)
// ==========================================
const activeYtPollers = new Map();

async function pollYouTubeMessages(ytSession, userKey, nextPageToken = null) {
  if (!ytSession.liveChatId) return;

  try {
    let url = `${YT_BASE_URL}/liveChat/messages?liveChatId=${ytSession.liveChatId}&part=snippet,authorDetails`;
    if (nextPageToken) url += `&pageToken=${nextPageToken}`;

    const res = await fetch(url, {
      headers: { 'Authorization': `Bearer ${ytSession.accessToken}` }
    });
    const data = await res.json();

    if (data.error) {
      ytSession.liveChatId = null;
      activeYtPollers.delete(ytSession.id);
      sendToUserClients(userKey, { type: 'yt_status', connected: false });
      sendToUserClients(userKey, {
        type: 'activity',
        platform: 'youtube',
        title: 'YouTube Desconectado',
        detail: 'La transmisión en vivo ha finalizado'
      });
      return;
    }

    if (data.items) {
      data.items.forEach(item => {
        const author = item.authorDetails.displayName;
        const snippet = item.snippet;

        if (snippet.type === 'textMessageEvent') {
          const ad = item.authorDetails;
          const ytBadges = [];
          if (ad.isChatOwner) ytBadges.push('owner');
          if (ad.isChatModerator) ytBadges.push('mod');
          if (ad.isChatSponsor) ytBadges.push('member');
          if (ad.isVerified) ytBadges.push('verified');

          sendToUserClients(userKey, {
            type: 'chat',
            platform: 'youtube',
            user: author,
            color: ad.isChatOwner ? '#fbbf24' : (ad.isChatModerator ? '#38bdf8' : (ad.isChatSponsor ? '#34d399' : '#FF5252')),
            text: snippet.displayMessage,
            badges: ytBadges,
            userId: ad.channelId || '',
            messageId: item.id || ''
          });
        } else if (snippet.type === 'superChatEvent') {
          const amount = snippet.superChatDetails?.amountDisplayString || '';
          const comment = snippet.superChatDetails?.userComment || '';
          sendToUserClients(userKey, {
            type: 'activity',
            platform: 'youtube',
            title: `Super Chat ${amount}`,
            detail: `${author}: ${comment}`
          });
        } else if (snippet.type === 'superStickerEvent') {
          const amount = snippet.superStickerDetails?.amountDisplayString || '';
          const alt = snippet.superStickerDetails?.superStickerMetadata?.altText || 'Sticker';
          sendToUserClients(userKey, {
            type: 'activity',
            platform: 'youtube',
            title: `Super Sticker ${amount}`,
            detail: `${author} envió un sticker (${alt})`
          });
        } else if (snippet.type === 'newSponsorEvent') {
          sendToUserClients(userKey, {
            type: 'activity',
            platform: 'youtube',
            title: 'Nuevo Miembro YT',
            detail: `${author} se unió como miembro del canal`
          });
        } else if (snippet.type === 'membershipGiftingEvent') {
          const count = snippet.membershipGiftingDetails?.giftMembershipsCount || 1;
          sendToUserClients(userKey, {
            type: 'activity',
            platform: 'youtube',
            title: '¡Membresías Regaladas!',
            detail: `${author} regaló ${count} membresías en YouTube`
          });
        }
      });
    }

    const waitMs = Math.max(data.pollingIntervalMillis || 5000, 5000);
    const timer = setTimeout(() => pollYouTubeMessages(ytSession, userKey, data.nextPageToken), waitMs);
    activeYtPollers.set(ytSession.id, timer);
  } catch (err) {
    const timer = setTimeout(() => pollYouTubeMessages(ytSession, userKey, nextPageToken), 10000);
    activeYtPollers.set(ytSession.id, timer);
  }
}

app.post('/api/youtube/connect', async (req, res) => {
  const yt = req.session.youtube;
  if (!yt) return res.status(401).json({ error: 'Primero inicia sesión con YouTube.' });

  try {
    const bcRes = await fetch(`${YT_BASE_URL}/liveBroadcasts?part=snippet,status&broadcastStatus=active`, {
      headers: { 'Authorization': `Bearer ${yt.accessToken}` }
    });
    const bcData = await bcRes.json();
    const liveChatId = bcData.items?.[0]?.snippet?.liveChatId;

    if (!liveChatId) {
      return res.status(404).json({ error: 'No estás en vivo en YouTube en este momento.' });
    }

    yt.liveChatId = liveChatId;
    const userKey = req.session.twitch ? `tw_${req.session.twitch.id}` : `yt_${yt.id}`;
    clearTimeout(activeYtPollers.get(yt.id));
    pollYouTubeMessages(yt, userKey);

    sendToUserClients(userKey, { type: 'yt_status', connected: true });
    sendToUserClients(userKey, {
      type: 'activity',
      platform: 'youtube',
      title: 'YouTube Conectado',
      detail: 'Leyendo chat y alertas de tu directo en vivo'
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Error de red conectando con YouTube.' });
  }
});

// ==========================================
// 6. EMOTES DE TWITCH SEPARADOS (MI CANAL vs SUSCRIPCIONES)
// ==========================================
app.get('/api/emotes/user', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.json({ channelEmotes: {}, subEmotes: {}, globalEmotes: {} });

  try {
    const headers = getTwitchHeaders(tw);
    const broadcasterId = tw.id;
    const channelEmotes = {};
    const subEmotes = {};
    const globalEmotes = {};

    const chRes = await fetch(`${TWITCH_HELIX_URL}/chat/emotes?broadcaster_id=${broadcasterId}`, { headers });
    if (chRes.ok) {
      const chData = await chRes.json();
      (chData.data || []).forEach(e => {
        channelEmotes[e.name] = `${EMOTE_CDN}/${e.id}/default/dark/2.0`;
      });
    }

    let cursor = '';
    do {
      let url = `${TWITCH_HELIX_URL}/chat/emotes/user?user_id=${broadcasterId}&broadcaster_id=${broadcasterId}`;
      if (cursor) url += `&after=${encodeURIComponent(cursor)}`;

      const uRes = await fetch(url, { headers });
      if (!uRes.ok) break;
      const uData = await uRes.json();

      (uData.data || []).forEach(e => {
        if (!channelEmotes[e.name]) {
          subEmotes[e.name] = `${EMOTE_CDN}/${e.id}/default/dark/2.0`;
        }
      });
      cursor = uData.pagination?.cursor || '';
    } while (cursor);

    const glRes = await fetch(`${TWITCH_HELIX_URL}/chat/emotes/global`, { headers });
    if (glRes.ok) {
      const glData = await glRes.json();
      (glData.data || []).forEach(e => {
        if (!channelEmotes[e.name] && !subEmotes[e.name]) {
          globalEmotes[e.name] = `${EMOTE_CDN}/${e.id}/default/dark/2.0`;
        }
      });
    }

    res.json({ channelEmotes, subEmotes, globalEmotes });
  } catch (err) {
    res.json({ channelEmotes: {}, subEmotes: {}, globalEmotes: {}, error: err.message });
  }
});

// ============================ww==============
// 7. ENVIAR MENSAJE AL CHAT (TWITCH Y YOUTUBE)
// ==========================================
app.post('/api/chat/send', async (req, res) => {
  const { message } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ ok: false, error: 'Mensaje vacío' });
  }

  const text = message.trim();
  const tw = req.session.twitch;
  const yt = req.session.youtube;
  const kk = req.session.kick;
  const tt = req.session.tiktok;

  const results = { twitch: false, youtube: false, kick: false };
  let errorMsg = '';
  let errorPlatform = 'twitch';

  // 1. Enviar a Twitch (solo si inició sesión con Twitch)
  if (tw) {
    try {
      const twRes = await fetch(`${TWITCH_HELIX_URL}/chat/messages`, {
        method: 'POST',
        headers: getTwitchHeaders(tw),
        body: JSON.stringify({
          broadcaster_id: tw.id,
          sender_id: tw.id,
          message: text
        })
      });
      const twData = await twRes.json().catch(() => ({}));
      results.twitch = twRes.ok && twData.data?.[0]?.is_sent !== false;
      if (!results.twitch) {
        errorMsg = twData.message || twData.data?.[0]?.drop_reason?.message || 'Twitch rechazó el envío';
        errorPlatform = 'twitch';
      }
    } catch (e) {
      errorMsg = 'Error de red enviando a Twitch';
      errorPlatform = 'twitch';
    }
  }

  // 2. Enviar a Kick (solo si inició sesión con Kick)
  if (kk && kk.accessToken) {
    try {
      const kickApiBase = ['https:/', 'api' + '.' + 'kick.com', 'public', 'v1'].join('/');
      let kkRes = await fetch(`${kickApiBase}/chat`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kk.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          broadcaster_user_id: Number(kk.id),
          content: text,
          type: 'user'
        })
      });

      if (!kkRes.ok) {
        kkRes = await fetch(`${kickApiBase}/chat`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${kk.accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            content: text,
            type: 'bot'
          })
        });
      }

      results.kick = kkRes.ok;
      if (!results.kick && !errorMsg) {
        const kkData = await kkRes.json().catch(() => ({}));
        errorMsg = kkData.message || 'Kick rechazó el envío (pulsa Salir y vuelve a entrar con Kick para renovar permisos).';
        errorPlatform = 'kick';
      }
    } catch (e) {
      if (!errorMsg) {
        errorMsg = 'Error de red enviando a Kick';
        errorPlatform = 'kick';
      }
    }
  }

  // 3. Enviar a YouTube (solo si inició sesión con YouTube)
  if (yt) {
    if (!yt.liveChatId) {
      if (!errorMsg) {
        errorMsg = 'YouTube no tiene chat 24/7, Enciende Directo para poder usar el chat.';
        errorPlatform = 'youtube';
      }
    } else {
      try {
        const ytRes = await fetch(`${YT_BASE_URL}/liveChat/messages?part=snippet`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${yt.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            snippet: {
              liveChatId: yt.liveChatId,
              type: 'textMessageEvent',
              textMessageDetails: { messageText: text }
            }
          })
        });
        results.youtube = ytRes.ok;
        if (!results.youtube && !errorMsg) {
          errorMsg = 'YouTube rechazó el envío';
          errorPlatform = 'youtube';
        }
      } catch (e) {
        if (!errorMsg) {
          errorMsg = 'Error de red enviando a YouTube';
          errorPlatform = 'youtube';
        }
      }
    }
  }

  // 4. Si solo inició sesión con TikTok
  if (!tw && !kk && !yt && tt && !errorMsg) {
    errorMsg = 'TikTok Live solo permite lectura de chat desde apps externas (no envío directo).';
    errorPlatform = 'tiktok';
  }

  const anySent = !!(results.twitch || results.youtube || results.kick);
  res.json({ ok: anySent, results, error: anySent ? '' : errorMsg, platform: errorPlatform });
});

// ==========================================
// 8. MODERACIÓN RÁPIDA EN TWITCH, YOUTUBE Y KICK
// ==========================================
app.post('/api/mod/action', async (req, res) => {
  const { platform = 'twitch', action, userId, messageId, duration } = req.body;

  try {
    // ---------------- TWITCH ----------------
    if (platform === 'twitch') {
      const tw = req.session.twitch;
      if (!tw) return res.status(401).json({ error: 'Inicia sesión con Twitch primero.' });

      const broadcasterId = tw.id;
      const headers = getTwitchHeaders(tw);

      if (action === 'delete' && messageId) {
        const url = `${TWITCH_HELIX_URL}/moderation/chat?broadcaster_id=${broadcasterId}&moderator_id=${broadcasterId}&message_id=${encodeURIComponent(messageId)}`;
        const r = await fetch(url, { method: 'DELETE', headers });
        if (!r.ok) {
          const errData = await r.json().catch(() => ({}));
          return res.status(r.status).json({ error: errData.message || 'No se pudo borrar el mensaje' });
        }
        return res.json({ ok: true });
      }

      if ((action === 'timeout' || action === 'ban') && userId) {
        const url = `${TWITCH_HELIX_URL}/moderation/bans?broadcaster_id=${broadcasterId}&moderator_id=${broadcasterId}`;
        const payload = {
          data: {
            user_id: userId,
            reason: 'Moderación rápida desde Stream Deck'
          }
        };
        if (action === 'timeout') payload.data.duration = duration || 600;

        const r = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });
        if (!r.ok) {
          const errData = await r.json().catch(() => ({}));
          return res.status(r.status).json({ error: errData.message || 'No se pudo sancionar al usuario' });
        }
        return res.json({ ok: true });
      }
    }

    // ---------------- YOUTUBE ----------------
    if (platform === 'youtube') {
      const yt = req.session.youtube;
      if (!yt || !yt.accessToken) return res.status(401).json({ error: 'Inicia sesión con YouTube primero.' });

      const ytHeaders = {
        'Authorization': `Bearer ${yt.accessToken}`,
        'Content-Type': 'application/json'
      };

      if (action === 'delete' && messageId) {
        const r = await fetch(`${YT_BASE_URL}/liveChat/messages?id=${encodeURIComponent(messageId)}`, {
          method: 'DELETE',
          headers: ytHeaders
        });
        if (!r.ok) {
          const errData = await r.json().catch(() => ({}));
          return res.status(r.status).json({ error: errData.error?.message || 'YouTube no permitió borrar este mensaje.' });
        }
        return res.json({ ok: true });
      }

      if ((action === 'timeout' || action === 'ban') && userId) {
        if (!yt.liveChatId) return res.status(400).json({ error: 'No hay un chat de directo activo en YouTube.' });
        const banBody = {
          snippet: {
            liveChatId: yt.liveChatId,
            type: action === 'timeout' ? 'temporary' : 'permanent',
            bannedUserDetails: { channelId: userId }
          }
        };
        if (action === 'timeout') banBody.snippet.banDurationSeconds = duration || 600;

        const r = await fetch(`${YT_BASE_URL}/liveChat/bans?part=snippet`, {
          method: 'POST',
          headers: ytHeaders,
          body: JSON.stringify(banBody)
        });
        if (!r.ok) {
          const errData = await r.json().catch(() => ({}));
          return res.status(r.status).json({ error: errData.error?.message || 'YouTube rechazó la sanción.' });
        }
        return res.json({ ok: true });
      }
    }

    // ---------------- KICK ----------------
    if (platform === 'kick') {
      const kk = req.session.kick;
      if (!kk || !kk.accessToken) return res.status(401).json({ error: 'Inicia sesión con Kick primero.' });

      if (action === 'delete') {
        return res.status(400).json({ error: 'La API pública de Kick aún no permite borrar mensajes individuales.' });
      }

      if ((action === 'timeout' || action === 'ban') && userId) {
        const kickApiBase = ['https:/', 'api' + '.' + 'kick.com', 'public', 'v1'].join('/');
        const banPayload = {
          broadcaster_user_id: Number(kk.id),
          user_id: Number(userId),
          reason: 'Moderación rápida desde Stream Deck'
        };
        if (action === 'timeout') banPayload.duration = Math.max(1, Math.round((duration || 600) / 60));

        const r = await fetch(`${kickApiBase}/moderation/bans`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${kk.accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(banPayload)
        });
        if (!r.ok) {
          const errData = await r.json().catch(() => ({}));
          return res.status(r.status).json({ error: errData.message || 'Kick rechazó la sanción (revisa el permiso moderation:ban).' });
        }
        return res.json({ ok: true });
      }
    }

    res.status(400).json({ error: 'Acción o ID inválido' });
  } catch (err) {
    res.status(500).json({ error: 'Error interno al moderar' });
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});
