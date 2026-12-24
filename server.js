require('dotenv').config();
const express = require('express');
const session = require('express-session');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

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

// Dominios construidos por partes para que nunca se recorten al copiar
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

// ==========================================
// 1. RUTAS DE INICIO DE SESIÓN (OAUTH2)
// ==========================================
app.get('/api/me', (req, res) => {
  const tw = req.session.twitch || null;
  const yt = req.session.youtube || null;
  res.json({
    authenticated: !!(tw || yt),
    twitch: tw ? { id: tw.id, login: tw.login, displayName: tw.displayName, avatar: tw.avatar } : null,
    youtube: yt ? { id: yt.id, title: yt.title, avatar: yt.avatar, connected: !!yt.liveChatId } : null
  });
});

// --- TWITCH LOGIN ---
app.get('/auth/twitch', (req, res) => {
  const clientId = (process.env.TWITCH_CLIENT_ID || '').trim();
  if (!clientId) {
    return res.status(500).send('Falta configurar TWITCH_CLIENT_ID en Render (Environment).');
  }

  const redirectUri = `${getBaseUrl(req)}/auth/twitch/callback`;
  const scopes = [
    'chat:read',
    'chat:edit',
    'user:write:chat',
    'moderator:read:followers',
    'bits:read',
    'channel:read:redemptions',
    'channel:manage:raids',
    'moderator:manage:chat_messages',
    'moderator:manage:banned_users'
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
  const { code } = req.query;
  if (!code) return res.redirect('/?error=twitch_denied');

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
    if (!tokenData.access_token) return res.redirect('/?error=twitch_token');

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
    res.redirect('/?error=twitch_server');
  }
});

// --- YOUTUBE (GOOGLE) LOGIN ---
app.get('/auth/google', (req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  if (!clientId) {
    return res.status(500).send('Falta configurar GOOGLE_CLIENT_ID en Render (Environment).');
  }

  const redirectUri = `${getBaseUrl(req)}/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: YT_SCOPE,
    access_type: 'offline',
    prompt: 'consent'
  });
  res.redirect(`${GOOGLE_AUTH_URL}?${params.toString()}`);
});

app.get('/auth/google/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.redirect('/?error=google_denied');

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
    if (!tokenData.access_token) return res.redirect('/?error=google_token');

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
    res.redirect('/?error=google_server');
  }
});

// --- CERRAR SESIÓN ---
app.post('/auth/logout', (req, res) => {
  const { platform } = req.body;
  if (platform === 'twitch') delete req.session.twitch;
  else if (platform === 'youtube') delete req.session.youtube;
  else req.session.destroy(() => {});
  res.json({ ok: true });
});

// ==========================================
// 2. WEBSOCKET POR USUARIO (EVENTSUB + CHAT)
// ==========================================
const activeTwitchSockets = new Map();

function sendToUserClients(userKey, payload) {
  const data = JSON.stringify(payload);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN && client.userKey === userKey) {
      client.send(data);
    }
  });
}

function ensureTwitchEventSub(twitchSession) {
  const userId = twitchSession.id;
  if (activeTwitchSockets.has(userId)) return;

  const twitchWs = new WebSocket('wss://eventsub.wss.twitch.tv/ws');
  activeTwitchSockets.set(userId, twitchWs);

  twitchWs.on('message', async (raw) => {
    const msg = JSON.parse(raw);
    const messageType = msg.metadata?.message_type;

    if (messageType === 'session_welcome') {
      const sessionId = msg.payload.session.id;
      const subscriptions = [
        { type: 'channel.chat.message', version: '1', condition: { broadcaster_user_id: userId, user_id: userId } },
        { type: 'channel.follow', version: '2', condition: { broadcaster_user_id: userId, moderator_user_id: userId } },
        { type: 'channel.cheer', version: '1', condition: { broadcaster_user_id: userId } },
        { type: 'channel.raid', version: '1', condition: { to_broadcaster_user_id: userId } },
        { type: 'channel.channel_points_custom_reward_redemption.add', version: '1', condition: { broadcaster_user_id: userId } }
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
      const userKey = `tw_${userId}`;

      if (subType === 'channel.chat.message') {
        const badges = {};
        (ev.badges || []).forEach(b => { badges[b.set_id] = b.id; });
        sendToUserClients(userKey, {
          type: 'chat',
          platform: 'twitch',
          messageId: ev.message_id,
          userId: ev.chatter_user_id,
          user: ev.chatter_user_name,
          color: ev.color || '#a855f7',
          text: ev.message.text,
          badges
        });
      } else if (subType === 'channel.follow') {
        sendToUserClients(userKey, { type: 'activity', platform: 'twitch', title: 'Nuevo Follow', detail: `${ev.user_name} te ha seguido` });
      } else if (subType === 'channel.cheer') {
        const user = ev.is_anonymous ? 'Anónimo' : ev.user_name;
        sendToUserClients(userKey, { type: 'activity', platform: 'twitch', title: `¡${ev.bits} Bits!`, detail: `${user}: ${ev.message || 'Envió bits'}` });
      } else if (subType === 'channel.raid') {
        sendToUserClients(userKey, { type: 'activity', platform: 'twitch', title: '¡Raid Entrante!', detail: `${ev.from_broadcaster_user_name} llegó con ${ev.viewers} viewers` });
      } else if (subType === 'channel.channel_points_custom_reward_redemption.add') {
        const extra = ev.user_input ? `: "${ev.user_input}"` : '';
        sendToUserClients(userKey, { type: 'activity', platform: 'twitch', title: `Canje: ${ev.reward.title}`, detail: `${ev.user_name} canjeó (${ev.reward.cost} pts)${extra}` });
      }
    }
  });

  twitchWs.on('close', () => activeTwitchSockets.delete(userId));
  twitchWs.on('error', () => activeTwitchSockets.delete(userId));
}

wss.on('connection', (ws, req) => {
  sessionParser(req, {}, () => {
    const tw = req.session?.twitch;
    const yt = req.session?.youtube;
    if (tw) {
      ws.userKey = `tw_${tw.id}`;
      ensureTwitchEventSub(tw);
    } else if (yt) {
      ws.userKey = `yt_${yt.id}`;
    }
  });
});

// ==========================================
// 3. INSIGNIAS Y EMOTES DE TWITCH
// ==========================================
app.get('/api/badges', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.json({ badges: {} });

  try {
    const headers = getTwitchHeaders(tw);
    const [globalRes, channelRes] = await Promise.all([
      fetch(`${TWITCH_HELIX_URL}/chat/badges/global`, { headers }),
      fetch(`${TWITCH_HELIX_URL}/chat/badges?broadcaster_id=${tw.id}`, { headers })
    ]);
    const globalData = await globalRes.json();
    const channelData = await channelRes.json();
    const badgeMap = {};

    (globalData.data || []).forEach(set => {
      badgeMap[set.set_id] = {};
      (set.versions || []).forEach(v => {
        badgeMap[set.set_id][v.id] = { url: v.image_url_2x || v.image_url_1x, title: v.title || set.set_id };
      });
    });
    (channelData.data || []).forEach(set => {
      if (!badgeMap[set.set_id]) badgeMap[set.set_id] = {};
      (set.versions || []).forEach(v => {
        badgeMap[set.set_id][v.id] = { url: v.image_url_2x || v.image_url_1x, title: v.title || set.set_id };
      });
    });
    res.json({ badges: badgeMap });
  } catch (err) {
    res.json({ badges: {} });
  }
});

app.get('/api/emotes/user', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.json({ channelEmotes: {}, subEmotes: {}, globalEmotes: {} });

  try {
    const headers = getTwitchHeaders(tw);
    const channelEmotes = {};
    const subEmotes = {};
    const globalEmotes = {};

    const chRes = await fetch(`${TWITCH_HELIX_URL}/chat/emotes?broadcaster_id=${tw.id}`, { headers });
    if (chRes.ok) {
      const chData = await chRes.json();
      (chData.data || []).forEach(e => { channelEmotes[e.name] = `${EMOTE_CDN}/${e.id}/default/dark/2.0`; });
    }

    let cursor = '';
    do {
      let url = `${TWITCH_HELIX_URL}/chat/emotes/user?user_id=${tw.id}&broadcaster_id=${tw.id}`;
      if (cursor) url += `&after=${encodeURIComponent(cursor)}`;
      const uRes = await fetch(url, { headers });
      if (!uRes.ok) break;
      const uData = await uRes.json();
      (uData.data || []).forEach(e => {
        if (!channelEmotes[e.name]) subEmotes[e.name] = `${EMOTE_CDN}/${e.id}/default/dark/2.0`;
      });
      cursor = uData.pagination?.cursor || '';
    } while (cursor);

    const glRes = await fetch(`${TWITCH_HELIX_URL}/chat/emotes/global`, { headers });
    if (glRes.ok) {
      const glData = await glRes.json();
      (glData.data || []).forEach(e => {
        if (!channelEmotes[e.name] && !subEmotes[e.name]) globalEmotes[e.name] = `${EMOTE_CDN}/${e.id}/default/dark/2.0`;
      });
    }
    res.json({ channelEmotes, subEmotes, globalEmotes });
  } catch (err) {
    res.json({ channelEmotes: {}, subEmotes: {}, globalEmotes: {} });
  }
});

// ==========================================
// 4. RAIDS Y MODERACIÓN EN TWITCH
// ==========================================
app.post('/api/raid', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.status(401).json({ error: 'Inicia sesión en Twitch primero.' });

  try {
    const targetUsername = (req.body.target || '').trim().toLowerCase();
    if (!targetUsername) return res.status(400).json({ error: 'Escribe el canal destino.' });

    const headers = getTwitchHeaders(tw);
    const userRes = await fetch(`${TWITCH_HELIX_URL}/users?login=${encodeURIComponent(targetUsername)}`, { headers });
    const userData = await userRes.json();
    const targetUser = userData.data?.[0];
    if (!targetUser) return res.status(404).json({ error: `Canal "${targetUsername}" no encontrado.` });

    const raidRes = await fetch(`${TWITCH_HELIX_URL}/raids?from_broadcaster_id=${tw.id}&to_broadcaster_id=${targetUser.id}`, { method: 'POST', headers });
    const raidData = await raidRes.json();
    if (!raidRes.ok) return res.status(raidRes.status).json({ error: raidData.message || 'No se pudo iniciar la raid.' });

    sendToUserClients(`tw_${tw.id}`, { type: 'activity', platform: 'twitch', title: 'Raid Iniciada', detail: `Enviando raid a ${targetUser.display_name}` });
    res.json({ ok: true, target: targetUser.display_name });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/raid', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.status(401).json({ error: 'Inicia sesión en Twitch.' });

  try {
    const unraidRes = await fetch(`${TWITCH_HELIX_URL}/raids?broadcaster_id=${tw.id}`, { method: 'DELETE', headers: getTwitchHeaders(tw) });
    if (!unraidRes.ok) return res.status(unraidRes.status).json({ error: 'No hay raid activa.' });
    sendToUserClients(`tw_${tw.id}`, { type: 'activity', platform: 'twitch', title: 'Raid Cancelada', detail: 'Se canceló la raid' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mod/action', async (req, res) => {
  const tw = req.session.twitch;
  if (!tw) return res.status(401).json({ error: 'Inicia sesión en Twitch.' });

  const { action, userId, messageId, duration } = req.body;
  const headers = getTwitchHeaders(tw);

  try {
    if (action === 'delete' && messageId) {
      const r = await fetch(`${TWITCH_HELIX_URL}/moderation/chat?broadcaster_id=${tw.id}&moderator_id=${tw.id}&message_id=${encodeURIComponent(messageId)}`, { method: 'DELETE', headers });
      if (!r.ok) return res.status(r.status).json({ error: 'No se pudo borrar el mensaje.' });
      return res.json({ ok: true });
    }
    if ((action === 'timeout' || action === 'ban') && userId) {
      const payload = { data: { user_id: userId, reason: 'Moderación desde Stream Deck' } };
      if (action === 'timeout') payload.data.duration = duration || 600;
      const r = await fetch(`${TWITCH_HELIX_URL}/moderation/bans?broadcaster_id=${tw.id}&moderator_id=${tw.id}`, { method: 'POST', headers, body: JSON.stringify(payload) });
      if (!r.ok) return res.status(r.status).json({ error: 'No se pudo aplicar la sanción.' });
      return res.json({ ok: true });
    }
    res.status(400).json({ error: 'Acción inválida' });
  } catch (err) {
    res.status(500).json({ error: 'Error al moderar' });
  }
});

// ==========================================
// 5. YOUTUBE LIVE CHAT (CON OAUTH DE USUARIO)
// ==========================================
const activeYtPollers = new Map();

async function pollYouTubeUser(ytSession, userKey, nextPageToken = null) {
  if (!ytSession.liveChatId) return;

  try {
    let url = `${YT_BASE_URL}/liveChat/messages?liveChatId=${ytSession.liveChatId}&part=snippet,authorDetails`;
    if (nextPageToken) url += `&pageToken=${nextPageToken}`;

    const res = await fetch(url, { headers: { 'Authorization': `Bearer ${ytSession.accessToken}` } });
    const data = await res.json();

    if (data.error) {
      ytSession.liveChatId = null;
      activeYtPollers.delete(ytSession.id);
      sendToUserClients(userKey, { type: 'yt_status', connected: false });
      return;
    }

    (data.items || []).forEach(item => {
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
          badges: ytBadges
        });
      } else if (snippet.type === 'superChatEvent') {
        sendToUserClients(userKey, {
          type: 'activity',
          platform: 'youtube',
          title: `Super Chat ${snippet.superChatDetails?.amountDisplayString || ''}`,
          detail: `${author}: ${snippet.superChatDetails?.userComment || ''}`
        });
      }
    });

    const waitMs = Math.max(data.pollingIntervalMillis || 5000, 5000);
    const timer = setTimeout(() => pollYouTubeUser(ytSession, userKey, data.nextPageToken), waitMs);
    activeYtPollers.set(ytSession.id, timer);
  } catch (err) {
    const timer = setTimeout(() => pollYouTubeUser(ytSession, userKey, nextPageToken), 10000);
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
      return res.status(404).json({ error: 'No se encontró un directo activo en tu cuenta de YouTube.' });
    }

    yt.liveChatId = liveChatId;
    const userKey = req.session.twitch ? `tw_${req.session.twitch.id}` : `yt_${yt.id}`;
    clearTimeout(activeYtPollers.get(yt.id));
    pollYouTubeUser(yt, userKey);

    sendToUserClients(userKey, { type: 'yt_status', connected: true });
    sendToUserClients(userKey, { type: 'activity', platform: 'youtube', title: 'YouTube Conectado', detail: 'Leyendo chat en vivo' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Error conectando con YouTube.' });
  }
});

// ==========================================
// 6. ENVIAR MENSAJE AL CHAT (TWITCH Y YOUTUBE)
// ==========================================
app.post('/api/chat/send', async (req, res) => {
  const { message, platforms } = req.body;
  if (!message || !message.trim()) return res.status(400).json({ ok: false, error: 'Mensaje vacío' });

  const results = { twitch: false, youtube: false };
  let errorMsg = '';

  if (platforms?.twitch && req.session.twitch) {
    const tw = req.session.twitch;
    const twRes = await fetch(`${TWITCH_HELIX_URL}/chat/messages`, {
      method: 'POST',
      headers: getTwitchHeaders(tw),
      body: JSON.stringify({ broadcaster_id: tw.id, sender_id: tw.id, message: message.trim() })
    });
    const twData = await twRes.json().catch(() => ({}));
    results.twitch = twRes.ok && twData.data?.[0]?.is_sent !== false;
    if (!results.twitch) errorMsg = twData.message || 'Error enviando a Twitch';
  }

  if (platforms?.youtube && req.session.youtube?.liveChatId) {
    const yt = req.session.youtube;
    const ytRes = await fetch(`${YT_BASE_URL}/liveChat/messages?part=snippet`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${yt.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        snippet: {
          liveChatId: yt.liveChatId,
          type: 'textMessageEvent',
          textMessageDetails: { messageText: message.trim() }
        }
      })
    });
    results.youtube = ytRes.ok;
    if (!results.youtube && !errorMsg) errorMsg = 'Error enviando a YouTube';
  }

  res.json({ ok: !!(results.twitch || results.youtube), results, error: errorMsg });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Servidor corriendo en puerto ${PORT}`));
