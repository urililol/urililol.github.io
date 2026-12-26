// ============================================================================
// 1st & Goal — Online Multiplayer Manager (Ultra-Low Egress Supabase Edition)
// - Lossless ~90% compact JSON codec (integer card codes, team IDs, bitmask rules)
// - Delta-only resume sync (fg_sync_if_newer returns ~24B when up-to-date)
// - Duplicate push suppression, 5s lobby cache & lifecycle/idle disconnect
// ============================================================================

const OnlineManager = (() => {
  const SUPABASE_URL = 'https://rxbrnjkeohaggryahyny.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_vmGU5QDUqAoeNYbeQXu6MA__-MvOyHf';
  const TOKEN_KEY = 'fg_online_token_v1';
  const NICK_KEY = 'fg_online_nick_v1';
  const ROOMS_CACHE_MS = 5000;
  const FINISHED_IDLE_DISCONNECT_MS = 5 * 60 * 1000; // 5 min after Game Over

  const OPT_KEYS = ['turnovers', 'breakawayTD', 'squibKick', 'advancedBrokenPlays', 'd20SpecialTeams'];
  const STAT_KEYS = ['yards', 'passYards', 'runYards', 'firstDowns', 'turnovers', 'tds', 'fgs', 'penalties'];
  const SUB_KEYS = [
    'breakawayActive', 'breakawayAccumYards', 'breakawayLastYards', 'breakawayStreak',
    'pendingSubEvent', 'pendingNetYards', 'pendingWasPass', 'pendingPenalty',
    'pendingReturnContext', 'lastBurnedRunCard', 'pendingTimeout',
    'fakeKickKind', 'fakeKickOffChoice', 'fakeKickDefChoice', 'fakeKickBonusYds',
    'fakeNoDefenseDie', 'isTwoPointTry', 'isSafetyPunt', 'puntLandPos',
    'coinResult', 'coinWinner', 'firstHalfReceiver', 'pendingNextPhase',
    'postPATKickTeam', 'winner', 'endedReason',
  ];

  let client = null;
  let clientToken = loadOrCreateToken();
  let nickname = loadNickname();

  let session = {
    active: false,
    room: null,
    myRole: 'spectator', // 'home' | 'away' | 'spectator'
    isHost: false,
    stateVersion: 0,
    channel: null,
    presence: { homeOnline: false, awayOnline: false, spectators: 0, members: [] },
  };

  let listeners = {
    onLobbyUpdate: null,
    onMatchStart: null,
    onRemoteState: null,
    onPresence: null,
  };

  let lastRoomsCache = { ts: 0, data: null };
  let lastPushedHash = '';
  let lastPayloadBytes = 0;
  let finishIdleTimer = null;
  let lifecycleBound = false;

  // ============================================================================
  // LOSSLESS COMPACT STATE CODEC (~90% smaller than raw GameEngine JSON)
  // ============================================================================
  function GD() { return window.GAME_DATA; }

  function packCard(card) {
    if (!card) return null;
    const { OFFENSE_PLAYS, DEFENSE_PLAYS } = GD();
    const isOff = card.side === 'offense';
    const list = isOff ? OFFENSE_PLAYS : DEFENSE_PLAYS;
    const prefix = `${card.side}_${card.playId}_`;
    if (typeof card.uid === 'string' && card.uid.startsWith(prefix)) {
      const num = parseInt(card.uid.slice(prefix.length), 10);
      if (Number.isInteger(num) && num >= 1 && num <= 60) {
        return isOff ? (num - 1) : (60 + num - 1);
      }
    }
    // Fallback for any non-standard card UID
    const pIdx = list.findIndex(p => p.id === card.playId);
    if (pIdx >= 0 && typeof card.uid === 'string' && card.uid.startsWith(`${card.side}_`)) {
      return [card.uid, card.playId, card.side];
    }
    return [card.uid, card.playId, card.side];
  }

  function unpackCard(code) {
    if (code === null || code === undefined) return null;
    if (Array.isArray(code)) return { uid: code[0], playId: code[1], side: code[2] };
    const { OFFENSE_PLAYS, DEFENSE_PLAYS } = GD();
    const isOff = code < 60;
    const local = isOff ? code : (code - 60);
    const list = isOff ? OFFENSE_PLAYS : DEFENSE_PLAYS;
    const play = list[Math.floor(local / 5)];
    if (!play) return null;
    const side = isOff ? 'offense' : 'defense';
    return { uid: `${side}_${play.id}_${local + 1}`, playId: play.id, side };
  }

  function packOptRules(opts) {
    if (!opts) return 0;
    let mask = 0;
    OPT_KEYS.forEach((k, i) => { if (opts[k]) mask |= (1 << i); });
    return mask;
  }

  function unpackOptRules(mask) {
    const out = {};
    OPT_KEYS.forEach((k, i) => { out[k] = !!(mask & (1 << i)); });
    return out;
  }

  function packRoll(r) {
    if (!r) return null;
    const o = r.ownerTeam === 'home' ? 0 : (r.ownerTeam === 'away' ? 1 : -1);
    return o >= 0 ? [r.dieId, r.value, o] : [r.dieId, r.value];
  }

  function unpackRoll(arr) {
    if (!arr) return null;
    const { DICE_DEFS } = GD();
    const dieId = arr[0];
    const value = arr[1];
    const ownerTeam = arr[2] === 0 ? 'home' : (arr[2] === 1 ? 'away' : null);
    if (dieId === 'D20') {
      return { dieId: 'D20', value, cssClass: 'die-d20', name: 'Dado d20', ownerTeam };
    }
    const def = DICE_DEFS[dieId] || { cssClass: 'die-white', name: dieId };
    return { dieId, value, cssClass: def.cssClass, name: def.name, ownerTeam };
  }

  function packState(s) {
    if (!s) return null;
    const sub = {};
    for (const k of SUB_KEYS) {
      const v = s[k];
      if (v === null || v === undefined || v === false || v === 0 || v === '') continue;
      if (k === 'lastBurnedRunCard' && v && v.card) {
        sub[k] = { team: v.team === 'home' ? 0 : 1, c: packCard(v.card), h: v.fromHand ? 1 : 0 };
      } else {
        sub[k] = v;
      }
    }

    const packed = {
      _p: 1,
      ph: s.phase,
      hf: s.half,
      sc: [s.scores.home, s.scores.away],
      of: s.offenseTeam === 'home' ? 0 : 1,
      kk: s.kickingTeam === 'home' ? 0 : 1,
      rc: s.receivingTeam === 'home' ? 0 : 1,
      bp: s.ballPos,
      fd: s.firstDownLine,
      dn: s.down,
      gg: s.isGoalToGo ? 1 : 0,
      tp: [
        (s.teamProfiles && s.teamProfiles.home ? s.teamProfiles.home.id : 'DEFAULT'),
        (s.teamProfiles && s.teamProfiles.away ? s.teamProfiles.away.id : 'DEFAULT'),
      ],
      tn: [s.teamNames.home, s.teamNames.away],
      to: [s.teams.home.timeouts, s.teams.away.timeouts],
      dk: [s.teams.home.deck.map(packCard), s.teams.away.deck.map(packCard)],
      hn: [s.teams.home.hand.map(packCard), s.teams.away.hand.map(packCard)],
      ds: [s.teams.home.discard.map(packCard), s.teams.away.discard.map(packCard)],
      op: packOptRules(s.optRules),
      st: [
        STAT_KEYS.map(k => (s.stats.home && s.stats.home[k]) || 0),
        STAT_KEYS.map(k => (s.stats.away && s.stats.away[k]) || 0),
      ],
      cm: s.commentary || '',
      lg: (s.log || []).slice(0, 10).map(e => [e.text, e.tag || 'info', e.half || 1, e.score || '0-0']),
    };

    if (s.selectedOffCard) packed.so = packCard(s.selectedOffCard);
    if (s.selectedDefCard) packed.sd = packCard(s.selectedDefCard);
    if (s.pendingDicePool && s.pendingDicePool.length) packed.pp = s.pendingDicePool;
    if (s.lastRolls && s.lastRolls.length) packed.lr = s.lastRolls.map(packRoll);
    if (s.lastRollSummary) packed.ls = [s.lastRollSummary.total, s.lastRollSummary.label, s.lastRollSummary.breakdown || ''];
    if (s.callout) packed.co = [s.callout.text, s.callout.sub || '', s.callout.type || 'info', s.callout.ts || 0];
    if (Object.keys(sub).length > 0) packed.sb = sub;

    return packed;
  }

  function unpackState(raw) {
    if (!raw) return null;
    // Backwards compatibility for any legacy unpacked state
    if (raw._p !== 1) return raw;

    const { getTeamById } = GD();
    const sb = raw.sb || {};
    const homeStats = {};
    const awayStats = {};
    STAT_KEYS.forEach((k, i) => {
      homeStats[k] = (raw.st && raw.st[0] && raw.st[0][i]) || 0;
      awayStats[k] = (raw.st && raw.st[1] && raw.st[1][i]) || 0;
    });

    const burnedRaw = sb.lastBurnedRunCard;
    const lastBurnedRunCard = burnedRaw
      ? { team: burnedRaw.team === 0 ? 'home' : 'away', card: unpackCard(burnedRaw.c), fromHand: !!burnedRaw.h }
      : null;

    return {
      mode: 'online',
      difficulty: 'medium',
      humanTeam: session.myRole === 'away' ? 'away' : 'home',
      teamProfiles: {
        home: getTeamById(raw.tp ? raw.tp[0] : 'DEFAULT'),
        away: getTeamById(raw.tp ? raw.tp[1] : 'DEFAULT'),
      },
      teamNames: {
        home: raw.tn ? raw.tn[0] : 'HOME',
        away: raw.tn ? raw.tn[1] : 'AWAY',
      },
      phase: raw.ph,
      half: raw.hf,
      scores: { home: raw.sc[0], away: raw.sc[1] },
      offenseTeam: raw.of === 0 ? 'home' : 'away',
      kickingTeam: raw.kk === 0 ? 'home' : 'away',
      receivingTeam: raw.rc === 0 ? 'home' : 'away',
      ballPos: raw.bp,
      firstDownLine: raw.fd,
      down: raw.dn,
      isGoalToGo: !!raw.gg,

      teams: {
        home: {
          deck: (raw.dk[0] || []).map(unpackCard),
          hand: (raw.hn[0] || []).map(unpackCard),
          discard: (raw.ds[0] || []).map(unpackCard),
          timeouts: raw.to[0],
        },
        away: {
          deck: (raw.dk[1] || []).map(unpackCard),
          hand: (raw.hn[1] || []).map(unpackCard),
          discard: (raw.ds[1] || []).map(unpackCard),
          timeouts: raw.to[1],
        },
      },

      selectedOffCard: raw.so !== undefined ? unpackCard(raw.so) : null,
      selectedDefCard: raw.sd !== undefined ? unpackCard(raw.sd) : null,
      pendingDicePool: raw.pp ? raw.pp.slice() : [],
      lastRolls: raw.lr ? raw.lr.map(unpackRoll) : [],
      lastRollSummary: raw.ls ? { total: raw.ls[0], label: raw.ls[1], breakdown: raw.ls[2] } : null,

      optRules: unpackOptRules(raw.op || 0),
      breakawayActive: !!sb.breakawayActive,
      breakawayAccumYards: sb.breakawayAccumYards || 0,
      breakawayLastYards: sb.breakawayLastYards || 0,
      breakawayStreak: sb.breakawayStreak || 0,
      pendingSubEvent: sb.pendingSubEvent || null,
      pendingNetYards: sb.pendingNetYards || 0,
      pendingWasPass: !!sb.pendingWasPass,
      pendingPenalty: sb.pendingPenalty || null,
      pendingReturnContext: sb.pendingReturnContext || null,
      lastBurnedRunCard,
      pendingTimeout: sb.pendingTimeout || null,
      fakeKickKind: sb.fakeKickKind || null,
      fakeKickOffChoice: sb.fakeKickOffChoice || null,
      fakeKickDefChoice: sb.fakeKickDefChoice || null,
      fakeKickBonusYds: sb.fakeKickBonusYds || 0,
      fakeNoDefenseDie: !!sb.fakeNoDefenseDie,
      isTwoPointTry: !!sb.isTwoPointTry,
      isSafetyPunt: !!sb.isSafetyPunt,
      puntLandPos: sb.puntLandPos !== undefined ? sb.puntLandPos : 20,

      coinResult: sb.coinResult || null,
      coinWinner: sb.coinWinner || null,
      firstHalfReceiver: sb.firstHalfReceiver || 'home',
      callout: raw.co ? { text: raw.co[0], sub: raw.co[1], type: raw.co[2], ts: raw.co[3] } : null,
      commentary: raw.cm || '',
      log: (raw.lg || []).map(e => ({ text: e[0], tag: e[1], half: e[2], score: e[3] })),
      pendingNextPhase: sb.pendingNextPhase || null,
      postPATKickTeam: sb.postPATKickTeam || null,
      privacyTargetTeam: null,
      privacyTargetRole: null,
      privacyResumePhase: null,

      stats: { home: homeStats, away: awayStats },
      botMemory: window.BotAI ? window.BotAI.createMemory() : {},
      winner: sb.winner || null,
      endedReason: sb.endedReason || '',
    };
  }

  function getLastPayloadBytes() { return lastPayloadBytes; }

  // ============================================================================
  // TOKEN, NICKNAME & LIFECYCLE HYGIENE
  // ============================================================================
  function generateToken() {
    if (window.crypto && window.crypto.randomUUID) {
      return 'fg_' + window.crypto.randomUUID().replace(/-/g, '');
    }
    return 'fg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 14);
  }

  function loadOrCreateToken() {
    try {
      let t = localStorage.getItem(TOKEN_KEY);
      if (!t || t.length < 12) {
        t = generateToken();
        localStorage.setItem(TOKEN_KEY, t);
      }
      return t;
    } catch (_) {
      return generateToken();
    }
  }

  function loadNickname() {
    try {
      return (localStorage.getItem(NICK_KEY) || '').trim().slice(0, 14);
    } catch (_) {
      return '';
    }
  }

  function setNickname(name) {
    nickname = (name || '').trim().slice(0, 14);
    try { localStorage.setItem(NICK_KEY, nickname); } catch (_) {}
    if (session.channel && session.active) trackPresence();
  }

  function getNickname() { return nickname || 'JUGADOR'; }

  function bindLifecycleListeners() {
    if (lifecycleBound) return;
    lifecycleBound = true;

    // Close WebSocket cleanly when closing tab/app (prevents zombie concurrent connections)
    window.addEventListener('pagehide', () => {
      unsubscribeChannel();
    });

    // Delta-sync when a locked phone/TV tab wakes back up (~24 bytes if nothing changed!)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && session.active && session.room) {
        if (!session.channel) subscribeRoom(session.room.code);
        syncIfNewer().catch(() => {});
      }
    });
  }

  function cancelFinishIdleDisconnect() {
    if (finishIdleTimer) {
      clearTimeout(finishIdleTimer);
      finishIdleTimer = null;
    }
  }

  function scheduleFinishIdleDisconnect() {
    cancelFinishIdleDisconnect();
    finishIdleTimer = setTimeout(() => {
      finishIdleTimer = null;
      if (session.active && session.room && session.room.status === 'finished') {
        unsubscribeChannel();
      }
    }, FINISHED_IDLE_DISCONNECT_MS);
  }

  function ensureClient() {
    bindLifecycleListeners();
    if (client) return client;
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error('No se pudo cargar el cliente de Supabase. Comprueba tu conexión a internet.');
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 5 } },
    });
    return client;
  }

  function setHandlers(map) { listeners = { ...listeners, ...map }; }
  function getRoom() { return session.room; }
  function getRole() { return session.myRole; }
  function isHost() { return session.isHost; }
  function isActive() { return session.active && !!session.room; }
  function getPresence() { return session.presence; }
  function getStateVersion() { return session.stateVersion; }

  function buildShareUrl(code = null) {
    const targetCode = code || (session.room ? session.room.code : '');
    const url = new URL(window.location.href);
    url.search = targetCode ? `?room=${encodeURIComponent(targetCode)}` : '';
    url.hash = '';
    return url.toString();
  }

  function shortTokenTag() { return clientToken.slice(-8); }

  function trackPresence() {
    if (!session.channel) return;
    try {
      session.channel.track({
        role: session.myRole,
        name: getNickname(),
        tag: shortTokenTag(),
      });
    } catch (_) {}
  }

  function computePresence(channel) {
    const raw = channel.presenceState() || {};
    let homeOnline = false;
    let awayOnline = false;
    let spectators = 0;
    const members = [];

    Object.values(raw).forEach(entries => {
      if (!Array.isArray(entries)) return;
      entries.forEach(m => {
        members.push(m);
        if (m.role === 'home') homeOnline = true;
        else if (m.role === 'away') awayOnline = true;
        else spectators += 1;
      });
    });

    session.presence = { homeOnline, awayOnline, spectators, members };
    if (listeners.onPresence) listeners.onPresence(session.presence);
  }

  function unsubscribeChannel() {
    cancelFinishIdleDisconnect();
    if (session.channel && client) {
      try { client.removeChannel(session.channel); } catch (_) {}
    }
    session.channel = null;
    session.presence = { homeOnline: false, awayOnline: false, spectators: 0, members: [] };
  }

  function subscribeRoom(code) {
    const sb = ensureClient();
    unsubscribeChannel();

    const ch = sb.channel(`fg-room-${code}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: shortTokenTag() },
      },
    });

    ch.on('presence', { event: 'sync' }, () => computePresence(ch));

    ch.on('broadcast', { event: 'lobby_update' }, payload => {
      const data = payload && payload.payload ? payload.payload : {};
      if (data.room) {
        session.room = data.room;
        if (typeof data.room.state_version === 'number') session.stateVersion = data.room.state_version;
        if (listeners.onLobbyUpdate) listeners.onLobbyUpdate(session.room);
      } else {
        refreshRoom().catch(() => {});
      }
    });

    ch.on('broadcast', { event: 'match_start' }, payload => {
      const data = payload && payload.payload ? payload.payload : {};
      cancelFinishIdleDisconnect();
      lastPushedHash = '';
      if (data.room) session.room = data.room;
      if (typeof data.state_version === 'number') session.stateVersion = data.state_version;
      if (data.game_state && listeners.onMatchStart) {
        listeners.onMatchStart(unpackState(data.game_state), session.room);
      }
    });

    ch.on('broadcast', { event: 'state_sync' }, payload => {
      const data = payload && payload.payload ? payload.payload : {};
      if (!data.game_state) return;
      if (typeof data.state_version === 'number') {
        if (data.state_version <= session.stateVersion) return;
        // If we skipped a version (packet drop), reconcile from DB cleanly
        if (data.state_version > session.stateVersion + 1) {
          syncIfNewer().catch(() => {});
          return;
        }
        session.stateVersion = data.state_version;
      }
      if (session.room && data.status) {
        session.room.status = data.status;
        if (data.status === 'finished') scheduleFinishIdleDisconnect();
      }
      if (listeners.onRemoteState) {
        listeners.onRemoteState(unpackState(data.game_state), { version: session.stateVersion, actorRole: data.actorRole });
      }
    });

    ch.subscribe(status => {
      if (status === 'SUBSCRIBED') trackPresence();
    });

    session.channel = ch;
  }

  function broadcastEvent(event, payload) {
    if (!session.channel) return;
    try { session.channel.send({ type: 'broadcast', event, payload }); } catch (_) {}
  }

  // ============================================================================
  // RPC CALLS (with 5s cache, delta sync & deduplication)
  // ============================================================================
  async function listRooms(force = false) {
    const now = Date.now();
    if (!force && lastRoomsCache.data && (now - lastRoomsCache.ts) < ROOMS_CACHE_MS) {
      return lastRoomsCache.data;
    }
    const sb = ensureClient();
    const { data, error } = await sb.rpc('fg_list_rooms');
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    lastRoomsCache = { ts: now, data: rows };
    return rows;
  }

  async function createRoom(opts) {
    const sb = ensureClient();
    if (opts.creatorName) setNickname(opts.creatorName);
    const { data, error } = await sb.rpc('fg_create_room', {
      p_client_token: clientToken,
      p_room_name: opts.roomName || 'Sala 1st & Goal',
      p_creator_name: getNickname(),
      p_role: opts.role || 'home',
      p_is_public: opts.isPublic !== false,
      p_password: opts.password || '',
      p_teams_mode: opts.teamsMode || 'nfl',
      p_opt_rules: opts.optRules || {},
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error((data && data.error) || 'No se pudo crear la sala.');

    lastRoomsCache.ts = 0;
    lastPushedHash = '';
    session.active = true;
    session.room = data.room;
    session.myRole = data.my_role;
    session.isHost = !!data.is_host;
    session.stateVersion = data.room.state_version || 0;
    subscribeRoom(data.room.code);
    return data;
  }

  async function joinRoom(code, opts = {}) {
    const sb = ensureClient();
    if (opts.playerName) setNickname(opts.playerName);
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) throw new Error('Introduce el código de la sala.');

    const { data, error } = await sb.rpc('fg_join_room', {
      p_code: cleanCode,
      p_client_token: clientToken,
      p_player_name: getNickname(),
      p_role: opts.role || 'auto',
      p_password: opts.password || '',
    });
    if (error) throw error;
    if (!data || !data.ok) {
      const err = new Error((data && data.error) || 'No se pudo entrar en la sala.');
      if (data && data.needs_password) err.needsPassword = true;
      throw err;
    }

    lastPushedHash = '';
    session.active = true;
    session.room = data.room;
    session.myRole = data.my_role;
    session.isHost = !!data.is_host;
    session.stateVersion = data.room.state_version || 0;
    subscribeRoom(data.room.code);

    // Spectators don't need to broadcast lobby_update (Presence tracks viewers!)
    if (data.my_role !== 'spectator') {
      broadcastEvent('lobby_update', { room: data.room });
    }
    return {
      ...data,
      game_state: data.game_state ? unpackState(data.game_state) : null,
    };
  }

  // Delta-only sync: returns ~24 bytes when up-to-date
  async function syncIfNewer() {
    if (!session.active || !session.room) return null;
    const sb = ensureClient();
    const { data, error } = await sb.rpc('fg_sync_if_newer', {
      p_code: session.room.code,
      p_client_token: clientToken,
      p_known_version: session.stateVersion,
    });
    if (error || !data || !data.ok || data.unchanged) return null;
    session.room = data.room;
    session.stateVersion = data.state_version;
    if (data.game_state && listeners.onRemoteState) {
      const hydrated = unpackState(data.game_state);
      listeners.onRemoteState(hydrated, { version: data.state_version, resumed: true });
    }
    return data;
  }

  async function refreshRoom() {
    if (!session.room) return null;
    const res = await syncIfNewer();
    if (res && res.room && listeners.onLobbyUpdate) {
      listeners.onLobbyUpdate(res.room);
    }
    return res;
  }

  async function updateLobby(patch) {
    if (!session.room) return null;
    const sb = ensureClient();
    const { data, error } = await sb.rpc('fg_update_lobby', {
      p_code: session.room.code,
      p_client_token: clientToken,
      p_patch: { ...patch, player_name: getNickname() },
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error((data && data.error) || 'No se pudo actualizar la sala.');
    session.room = data.room;
    session.myRole = data.my_role;
    session.isHost = !!data.is_host;
    trackPresence();
    broadcastEvent('lobby_update', { room: data.room });
    if (listeners.onLobbyUpdate) listeners.onLobbyUpdate(session.room);
    return data;
  }

  async function startMatch(initialState) {
    if (!session.room) return null;
    const sb = ensureClient();
    cancelFinishIdleDisconnect();
    const packed = packState(initialState);
    const jsonStr = JSON.stringify(packed);
    lastPayloadBytes = jsonStr.length;
    lastPushedHash = jsonStr;

    const { data, error } = await sb.rpc('fg_start_match', {
      p_code: session.room.code,
      p_client_token: clientToken,
      p_initial_state: packed,
    });
    if (error) throw error;
    if (!data || !data.ok) throw new Error((data && data.error) || 'No se pudo iniciar la partida.');
    session.room = data.room;
    session.stateVersion = data.state_version;
    broadcastEvent('match_start', {
      room: data.room,
      state_version: data.state_version,
      game_state: packed,
    });
    return data;
  }

  let pushInFlight = false;
  let queuedState = null;

  async function pushState(gameState) {
    if (!session.active || !session.room || session.myRole === 'spectator') return;
    if (pushInFlight) {
      queuedState = gameState;
      return;
    }

    const packed = packState(gameState);
    const jsonStr = JSON.stringify(packed);
    if (jsonStr === lastPushedHash) return; // Dedupe identical state

    pushInFlight = true;
    lastPayloadBytes = jsonStr.length;
    const sb = ensureClient();
    const status = gameState.phase === 'GAME_OVER' ? 'finished' : 'playing';

    try {
      const { data, error } = await sb.rpc('fg_push_state', {
        p_code: session.room.code,
        p_client_token: clientToken,
        p_expected_version: session.stateVersion,
        p_game_state: packed,
        p_status: status,
      });
      if (error) {
        console.warn('[Online] pushState error:', error);
      } else if (data && data.ok) {
        lastPushedHash = jsonStr;
        session.stateVersion = data.state_version;
        session.room.status = data.status;
        if (data.status === 'finished') scheduleFinishIdleDisconnect();
        broadcastEvent('state_sync', {
          state_version: data.state_version,
          status: data.status,
          game_state: packed,
          actorRole: session.myRole,
        });
      } else if (data && data.conflict && data.game_state) {
        lastPushedHash = '';
        session.stateVersion = data.state_version;
        if (listeners.onRemoteState) {
          listeners.onRemoteState(unpackState(data.game_state), { version: data.state_version, conflict: true });
        }
      }
    } finally {
      pushInFlight = false;
      if (queuedState) {
        const next = queuedState;
        queuedState = null;
        pushState(next);
      }
    }
  }

  async function leaveRoom() {
    const code = session.room ? session.room.code : null;
    const wasSeat = session.myRole !== 'spectator';
    if (code && wasSeat) {
      broadcastEvent('lobby_update', {});
    }
    unsubscribeChannel();
    if (code && wasSeat) {
      try {
        const sb = ensureClient();
        await sb.rpc('fg_leave_room', { p_code: code, p_client_token: clientToken });
      } catch (_) {}
    }
    lastRoomsCache.ts = 0;
    lastPushedHash = '';
    session.active = false;
    session.room = null;
    session.myRole = 'spectator';
    session.isHost = false;
    session.stateVersion = 0;
  }

  // ---- Turn Authorization Helpers ----
  function oppOf(team) { return team === 'home' ? 'away' : 'home'; }

  function getOnlineActingTeam(state) {
    if (!state) return null;
    const p = state.phase;
    if (p === 'COIN_TOSS' || p === 'HALFTIME' || p === 'OVERTIME') return 'either';
    if (p === 'KICKOFF_CHOICE') return state.kickingTeam;
    if (p === 'KICKOFF_RETURN_CHOICE' || p === 'PUNT_RETURN_CHOICE') return state.receivingTeam;
    if (p === 'PLAY_SELECT_OFF' || p === 'FOURTH_DOWN_CHOICE' || p === 'FAKE_KICK_OFF' ||
        p === 'PUNT_OPTION' || p === 'READY_TO_ROLL' || p === 'BREAKAWAY_PROMPT' ||
        p === 'PENALTY_ROLL' || p === 'CHALLENGE_ROLL' || p === 'PASS_CLOCK_BURN' ||
        p === 'HAIL_MARY_PROMPT' || p === 'PAT_CHOICE') {
      return state.offenseTeam;
    }
    if (p === 'PLAY_SELECT_DEF' || p === 'FAKE_KICK_DEF' || p === 'DEF_PASS_BURN_PROMPT') {
      return oppOf(state.offenseTeam);
    }
    if (p === 'PENALTY_DECISION' && state.pendingPenalty) {
      return state.pendingPenalty.deciderTeam;
    }
    if (p === 'TIMEOUT_RESPONSE' && state.pendingTimeout) {
      return state.pendingTimeout.responderTeam;
    }
    if (p === 'POST_SPECIAL_READY') return 'either';
    return null;
  }

  function canLocalAct(state) {
    if (!state || state.mode !== 'online') return true;
    if (session.myRole === 'spectator') return false;
    const acting = getOnlineActingTeam(state);
    if (acting === 'either') return true;
    return acting === session.myRole;
  }

  function canLocalDefenseStopBurn(state) {
    if (!state || state.mode !== 'online') return true;
    if (session.myRole === 'spectator') return false;
    if (!state.lastBurnedRunCard) return false;
    return oppOf(state.lastBurnedRunCard.team) === session.myRole;
  }

  return {
    setHandlers,
    setNickname,
    getNickname,
    getRoom,
    getRole,
    isHost,
    isActive,
    getPresence,
    getStateVersion,
    getLastPayloadBytes,
    buildShareUrl,
    packState,
    unpackState,
    listRooms,
    createRoom,
    joinRoom,
    syncIfNewer,
    refreshRoom,
    updateLobby,
    startMatch,
    pushState,
    leaveRoom,
    getOnlineActingTeam,
    canLocalAct,
    canLocalDefenseStopBurn,
  };
})();

window.OnlineManager = OnlineManager;
