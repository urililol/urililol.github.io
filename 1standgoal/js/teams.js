// ============================================================================
// 1st & Goal — NFL Expansion Teams (32 Franchises + Classic Default)
// Modifies ONLY the 7 Team Dice: R, Iv, Br (Run), Y, Bl, G (Pass), D (Defense)
// The 3 Game Dice (P, REF, PEN) remain unchanged across all teams.
// ============================================================================

(() => {
  const { DICE_DEFS } = window.GAME_DATA;

  const TEAM_DICE_IDS = ['R', 'Iv', 'Br', 'Y', 'Bl', 'G', 'D'];

  const DICE_BALANCE = {
    R:  { ratingKey: 'run',  scale: 0.28, min: 0,  max: 8,  asc: true },
    Iv: { ratingKey: 'run',  scale: 0.36, min: 0,  max: 11, asc: true },
    Br: { ratingKey: 'run',  scale: 0.44, min: 1,  max: 14, asc: true },
    Y:  { ratingKey: 'pass', scale: 0.44, min: 3,  max: 15, asc: true },
    Bl: { ratingKey: 'pass', scale: 0.52, min: 5,  max: 18, asc: true },
    G:  { ratingKey: 'pass', scale: 0.60, min: 7,  max: 22, asc: true },
    D:  { ratingKey: 'def',  scale: -0.34, min: -6, max: 2, asc: false },
  };

  // Balanced face-modification order so deltas spread evenly across mid/outer faces
  const DIST_ORDER = [2, 3, 1, 4, 0, 5];

  function buildTeamDice(ratings) {
    const dice = {};
    for (const dieId of TEAM_DICE_IDS) {
      const cfg = DICE_BALANCE[dieId];
      const baseFaces = DICE_DEFS[dieId].faces.slice();
      const rating = ratings[cfg.ratingKey];
      const sumDelta = Math.round((rating - 80) * cfg.scale);

      if (sumDelta === 0) {
        dice[dieId] = baseFaces;
        continue;
      }

      const faces = baseFaces.slice();
      const step = sumDelta > 0 ? 1 : -1;
      let remaining = Math.abs(sumDelta);
      let cursor = 0;
      let guard = 0;

      while (remaining > 0 && guard++ < 120) {
        const idx = DIST_ORDER[cursor % DIST_ORDER.length];
        cursor += 1;
        const nextVal = faces[idx] + step;
        if (nextVal < cfg.min || nextVal > cfg.max) continue;
        faces[idx] = nextVal;
        remaining -= 1;
      }

      faces.sort((a, b) => (cfg.asc ? a - b : b - a));
      dice[dieId] = faces;
    }
    return dice;
  }

  function makeTeam(def) {
    const ovr = Math.round((def.ratings.def + def.ratings.run + def.ratings.pass) / 3);
    const ratings = {
      def: def.ratings.def,
      run: def.ratings.run,
      pass: def.ratings.pass,
      ovr,
    };
    return {
      id: def.id,
      abbr: def.abbr || def.id,
      city: def.city,
      name: def.name,
      conference: def.conference,
      division: def.division,
      colors: def.colors,
      style: def.style,
      ratings,
      dice: def.isDefault
        ? {
            R:  DICE_DEFS.R.faces.slice(),
            Iv: DICE_DEFS.Iv.faces.slice(),
            Br: DICE_DEFS.Br.faces.slice(),
            Y:  DICE_DEFS.Y.faces.slice(),
            Bl: DICE_DEFS.Bl.faces.slice(),
            G:  DICE_DEFS.G.faces.slice(),
            D:  DICE_DEFS.D.faces.slice(),
          }
        : buildTeamDice(ratings),
    };
  }

  const DEFAULT_TEAM = makeTeam({
    id: 'DEFAULT',
    abbr: 'DEF',
    city: 'Clásico',
    name: 'Default',
    conference: 'BASE',
    division: 'Juego Base',
    colors: { primary: '#1d4ed8', secondary: '#d97706', text: '#ffffff' },
    style: 'Dados oficiales estándar del juego de mesa',
    ratings: { def: 80, run: 80, pass: 80 },
    isDefault: true,
  });

  // All 32 NFL Franchises (Ratings: DEF / RUN / PASS in [70..95], OVR in [75..89])
  const NFL_TEAMS = [
    // ---- AFC EAST ----
    makeTeam({
      id: 'BUF', city: 'Buffalo', name: 'Bills', conference: 'AFC', division: 'AFC East',
      colors: { primary: '#00338D', secondary: '#C60C30', text: '#ffffff' },
      style: 'Ataque aéreo explosivo con gran movilidad terrestre',
      ratings: { def: 84, run: 88, pass: 92 },
    }),
    makeTeam({
      id: 'MIA', city: 'Miami', name: 'Dolphins', conference: 'AFC', division: 'AFC East',
      colors: { primary: '#008E97', secondary: '#FC4C02', text: '#ffffff' },
      style: 'Velocidad exterior y pases rápidos de alta ganancia',
      ratings: { def: 79, run: 83, pass: 86 },
    }),
    makeTeam({
      id: 'NE', city: 'New England', name: 'Patriots', conference: 'AFC', division: 'AFC East',
      colors: { primary: '#002244', secondary: '#C60C30', text: '#ffffff' },
      style: 'Equipo en reconstrucción con defensa disciplinada',
      ratings: { def: 80, run: 77, pass: 74 },
    }),
    makeTeam({
      id: 'NYJ', city: 'New York', name: 'Jets', conference: 'AFC', division: 'AFC East',
      colors: { primary: '#125740', secondary: '#FFFFFF', text: '#ffffff' },
      style: 'Fuerte unidad defensiva y juego terrestre físico',
      ratings: { def: 87, run: 78, pass: 76 },
    }),

    // ---- AFC NORTH ----
    makeTeam({
      id: 'BAL', city: 'Baltimore', name: 'Ravens', conference: 'AFC', division: 'AFC North',
      colors: { primary: '#241773', secondary: '#9E7C0C', text: '#ffffff' },
      style: 'Aplanadora terrestre imparable y ataque muy completo',
      ratings: { def: 85, run: 95, pass: 87 },
    }),
    makeTeam({
      id: 'CIN', city: 'Cincinnati', name: 'Bengals', conference: 'AFC', division: 'AFC North',
      colors: { primary: '#FB4F14', secondary: '#000000', text: '#ffffff' },
      style: 'Juego aéreo de élite capaz de remontar cualquier partido',
      ratings: { def: 74, run: 78, pass: 95 },
    }),
    makeTeam({
      id: 'CLE', city: 'Cleveland', name: 'Browns', conference: 'AFC', division: 'AFC North',
      colors: { primary: '#311D00', secondary: '#FF3C00', text: '#ffffff' },
      style: 'Defensa feroz que gana partidos a marcador bajo',
      ratings: { def: 88, run: 76, pass: 71 },
    }),
    makeTeam({
      id: 'PIT', city: 'Pittsburgh', name: 'Steelers', conference: 'AFC', division: 'AFC North',
      colors: { primary: '#101820', secondary: '#FFB612', text: '#FFB612' },
      style: 'Muro defensivo clásico apoyado en carrera física',
      ratings: { def: 91, run: 82, pass: 77 },
    }),

    // ---- AFC SOUTH ----
    makeTeam({
      id: 'HOU', city: 'Houston', name: 'Texans', conference: 'AFC', division: 'AFC South',
      colors: { primary: '#03202F', secondary: '#A71930', text: '#ffffff' },
      style: 'Defensa agresiva y pase vertical bien balanceado',
      ratings: { def: 88, run: 80, pass: 85 },
    }),
    makeTeam({
      id: 'IND', city: 'Indianapolis', name: 'Colts', conference: 'AFC', division: 'AFC South',
      colors: { primary: '#002C5F', secondary: '#A2AAAD', text: '#ffffff' },
      style: 'Ataque físico por tierra que consume mucho reloj',
      ratings: { def: 78, run: 87, pass: 76 },
    }),
    makeTeam({
      id: 'JAX', city: 'Jacksonville', name: 'Jaguars', conference: 'AFC', division: 'AFC South',
      colors: { primary: '#006778', secondary: '#D7A22A', text: '#ffffff' },
      style: 'Equipo impredecible inclinado al pase medio',
      ratings: { def: 75, run: 79, pass: 81 },
    }),
    makeTeam({
      id: 'TEN', city: 'Tennessee', name: 'Titans', conference: 'AFC', division: 'AFC South',
      colors: { primary: '#0C2340', secondary: '#4B92DB', text: '#ffffff' },
      style: 'Desafío underdog con defensa compacta y ataque corto',
      ratings: { def: 79, run: 76, pass: 70 },
    }),

    // ---- AFC WEST ----
    makeTeam({
      id: 'DEN', city: 'Denver', name: 'Broncos', conference: 'AFC', division: 'AFC West',
      colors: { primary: '#FB4F14', secondary: '#002244', text: '#ffffff' },
      style: 'Secundaria asfixiante y ataque muy disciplinado',
      ratings: { def: 92, run: 79, pass: 81 },
    }),
    makeTeam({
      id: 'KC', city: 'Kansas City', name: 'Chiefs', conference: 'AFC', division: 'AFC West',
      colors: { primary: '#E31837', secondary: '#FFB81C', text: '#ffffff' },
      style: 'Ataque aéreo letal respaldado por una gran defensa',
      ratings: { def: 88, run: 82, pass: 93 },
    }),
    makeTeam({
      id: 'LV', city: 'Las Vegas', name: 'Raiders', conference: 'AFC', division: 'AFC West',
      colors: { primary: '#000000', secondary: '#A5ACAF', text: '#ffffff' },
      style: 'Conjunto duro en defensa pero irregular en ataque',
      ratings: { def: 80, run: 73, pass: 77 },
    }),
    makeTeam({
      id: 'LAC', city: 'Los Angeles', name: 'Chargers', conference: 'AFC', division: 'AFC West',
      colors: { primary: '#0080C6', secondary: '#FFC20E', text: '#ffffff' },
      style: 'Bloque sólido en todas las líneas con brazo potente',
      ratings: { def: 89, run: 82, pass: 85 },
    }),

    // ---- NFC EAST ----
    makeTeam({
      id: 'DAL', city: 'Dallas', name: 'Cowboys', conference: 'NFC', division: 'NFC East',
      colors: { primary: '#003594', secondary: '#869397', text: '#ffffff' },
      style: 'Peligroso en pase intermedio con chispazos defensivos',
      ratings: { def: 81, run: 76, pass: 85 },
    }),
    makeTeam({
      id: 'NYG', city: 'New York', name: 'Giants', conference: 'NFC', division: 'NFC East',
      colors: { primary: '#0B2265', secondary: '#A71930', text: '#ffffff' },
      style: 'Reto táctico con buena presión frontal',
      ratings: { def: 81, run: 75, pass: 72 },
    }),
    makeTeam({
      id: 'PHI', city: 'Philadelphia', name: 'Eagles', conference: 'NFC', division: 'NFC East',
      colors: { primary: '#004C54', secondary: '#A5ACAF', text: '#ffffff' },
      style: 'Línea dominante por tierra y defensa de élite',
      ratings: { def: 89, run: 94, pass: 85 },
    }),
    makeTeam({
      id: 'WAS', city: 'Washington', name: 'Commanders', conference: 'NFC', division: 'NFC East',
      colors: { primary: '#5A1414', secondary: '#FFB612', text: '#FFB612' },
      style: 'Ofensiva dinámica de doble amenaza muy agresiva',
      ratings: { def: 79, run: 88, pass: 88 },
    }),

    // ---- NFC NORTH ----
    makeTeam({
      id: 'CHI', city: 'Chicago', name: 'Bears', conference: 'NFC', division: 'NFC North',
      colors: { primary: '#0B162A', secondary: '#C83803', text: '#ffffff' },
      style: 'Defensa sólida y equilibrio entre carrera y pase',
      ratings: { def: 83, run: 79, pass: 80 },
    }),
    makeTeam({
      id: 'DET', city: 'Detroit', name: 'Lions', conference: 'NFC', division: 'NFC North',
      colors: { primary: '#0076B6', secondary: '#B0B7BC', text: '#ffffff' },
      style: 'Máquina ofensiva imparable tanto por tierra como aire',
      ratings: { def: 82, run: 93, pass: 91 },
    }),
    makeTeam({
      id: 'GB', city: 'Green Bay', name: 'Packers', conference: 'NFC', division: 'NFC North',
      colors: { primary: '#203731', secondary: '#FFB612', text: '#FFB612' },
      style: 'Equipo muy completo y fiable en cualquier situación',
      ratings: { def: 84, run: 87, pass: 85 },
    }),
    makeTeam({
      id: 'MIN', city: 'Minnesota', name: 'Vikings', conference: 'NFC', division: 'NFC North',
      colors: { primary: '#4F2683', secondary: '#FFC62F', text: '#ffffff' },
      style: 'Blitzes constantes y juego aéreo vertical muy fino',
      ratings: { def: 88, run: 80, pass: 88 },
    }),

    // ---- NFC SOUTH ----
    makeTeam({
      id: 'ATL', city: 'Atlanta', name: 'Falcons', conference: 'NFC', division: 'NFC South',
      colors: { primary: '#A71930', secondary: '#000000', text: '#ffffff' },
      style: 'Gran poder de carrera que abre rutas de pase',
      ratings: { def: 77, run: 88, pass: 81 },
    }),
    makeTeam({
      id: 'CAR', city: 'Carolina', name: 'Panthers', conference: 'NFC', division: 'NFC South',
      colors: { primary: '#0085CA', secondary: '#101820', text: '#ffffff' },
      style: 'Underdog aguerrido que sorprende con carreras rápidas',
      ratings: { def: 71, run: 82, pass: 75 },
    }),
    makeTeam({
      id: 'NO', city: 'New Orleans', name: 'Saints', conference: 'NFC', division: 'NFC South',
      colors: { primary: '#101820', secondary: '#D3BC8D', text: '#D3BC8D' },
      style: 'Perfil equilibrado muy parecido a los dados base',
      ratings: { def: 80, run: 81, pass: 78 },
    }),
    makeTeam({
      id: 'TB', city: 'Tampa Bay', name: 'Buccaneers', conference: 'NFC', division: 'NFC South',
      colors: { primary: '#D50A0A', secondary: '#34302B', text: '#ffffff' },
      style: 'Ataque vertical con gran empuje terrestre',
      ratings: { def: 80, run: 85, pass: 88 },
    }),

    // ---- NFC WEST ----
    makeTeam({
      id: 'ARI', city: 'Arizona', name: 'Cardinals', conference: 'NFC', division: 'NFC West',
      colors: { primary: '#97233F', secondary: '#000000', text: '#ffffff' },
      style: 'Velocidad por tierra y jugadas creativas',
      ratings: { def: 78, run: 86, pass: 81 },
    }),
    makeTeam({
      id: 'LAR', city: 'Los Angeles', name: 'Rams', conference: 'NFC', division: 'NFC West',
      colors: { primary: '#003594', secondary: '#FFA300', text: '#ffffff' },
      style: 'Ataque aéreo quirúrgico apoyado en buena carrera',
      ratings: { def: 82, run: 84, pass: 89 },
    }),
    makeTeam({
      id: 'SF', city: 'San Francisco', name: '49ers', conference: 'NFC', division: 'NFC West',
      colors: { primary: '#AA0000', secondary: '#B3995D', text: '#ffffff' },
      style: 'Élite táctica con balance demoledor en las 3 fases',
      ratings: { def: 86, run: 89, pass: 86 },
    }),
    makeTeam({
      id: 'SEA', city: 'Seattle', name: 'Seahawks', conference: 'NFC', division: 'NFC West',
      colors: { primary: '#002244', secondary: '#69BE28', text: '#69BE28' },
      style: 'Defensa sólida y buen juego de pase exterior',
      ratings: { def: 84, run: 80, pass: 84 },
    }),
  ];

  const ALL_TEAMS = [DEFAULT_TEAM, ...NFL_TEAMS];
  const TEAM_MAP = Object.fromEntries(ALL_TEAMS.map(t => [t.id, t]));
  const NFL_DIVISIONS = [
    'AFC East', 'AFC North', 'AFC South', 'AFC West',
    'NFC East', 'NFC North', 'NFC South', 'NFC West',
  ];

  function getTeamById(id) {
    return TEAM_MAP[id] || DEFAULT_TEAM;
  }

  function getRandomNflTeam(excludeId = null) {
    const pool = excludeId ? NFL_TEAMS.filter(t => t.id !== excludeId) : NFL_TEAMS;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function getTeamDieFaces(teamId, dieId) {
    if (TEAM_DICE_IDS.includes(dieId)) {
      const team = getTeamById(teamId);
      if (team && team.dice && team.dice[dieId]) {
        return team.dice[dieId];
      }
    }
    return DICE_DEFS[dieId].faces;
  }

  Object.assign(window.GAME_DATA, {
    TEAM_DICE_IDS,
    DEFAULT_TEAM,
    NFL_TEAMS,
    ALL_TEAMS,
    TEAM_MAP,
    NFL_DIVISIONS,
    buildTeamDice,
    getTeamById,
    getRandomNflTeam,
    getTeamDieFaces,
  });
})();
