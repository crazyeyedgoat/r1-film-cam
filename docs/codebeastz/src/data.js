/* CODEBEASTZ — src/data.js (owner: CODE)
 * Static game data: SPECIES (150), MOVES (75), ABILITIES (36), ITEMS, plus lookup helpers.
 * Species names/concepts come from art/CONCEPTS.md (ART). Pure data, no DOM.
 *
 * Ids are FROZEN labels (DESIGN §7). Every species carries explicit tribe/line/stage/stages/evolve/mega fields:
 * read those, never derive anything from the id. 0-98 three-stage lines, 99 SCRAPWIRE, 100-123 two-stage lines,
 * 124-144 singles, 145 mythic, 146-149 secret megas.
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var D = CB.data = CB.data || {};

  D.TRIBES = ['rust', 'rot', 'void'];
  D.TRIBE_NAMES = ['RUST', 'ROT', 'VOID'];
  D.CLASSES = ['magic', 'tech', 'power'];
  D.VARIANTS = ['normal', 'special', 'holo'];
  D.VARIANT_MULT = { normal: 1, special: 1.08, holo: 1.15 };
  D.RARITY_NAMES = ['', 'common', 'uncommon', 'rare', 'epic', 'mythic'];
  D.STATS = ['hp', 'atk', 'def', 'spd'];
  D.MAX_LEVEL = 50;
  D.TEAM_MAX = 3;
  D.BOX_MAX = 60;
  // learn levels for the 10 moves of a line; stage 0 learns the first 5, stage 1 the first 7, stage 2 all 10
  D.LEARN_LEVELS = [1, 4, 8, 12, 16, 22, 28, 34, 40, 46];
  D.STAGE_LEARN_COUNT = [5, 7, 10];
  D.EVOLVE_AT = [16, 34];
  // class triangle: MAGIC > POWER > TECH > MAGIC
  D.BEATS = { magic: 'power', power: 'tech', tech: 'magic' };
  D.classMult = function (atkCls, defCls) {
    if (!atkCls || !defCls || atkCls === defCls) return 1;
    if (D.BEATS[atkCls] === defCls) return 1.5;
    if (D.BEATS[defCls] === atkCls) return 0.67;
    return 1;
  };

  // ---------------------------------------------------------------------------------------------
  // MOVES. cool = turns the move is unavailable after use (0..2). power 0 = status move.
  // effect fields (all optional, combinable):
  //   corrode: chance      target corroded (1/10 max HP per turn, 4 turns)
  //   stun: chance         target loses its next action
  //   shield: turns        user takes 50% damage for N turns
  //   drain: frac          user heals frac of damage dealt
  //   heal: frac           user heals frac of max HP
  //   cleanse: true        user cures corrode/stun and resets negative stages
  //   buff: {stat, n}      user stat stage +n (stages -3..+3, ×(1+0.25·n) or ÷)
  //   debuff: {stat, n, chance?}  target stat stage -n
  //   hits: [min, max]     multi-hit (power is per hit)
  //   first: true          acts before normal moves
  //   crit: bonus          extra crit chance (base 1/16)
  //   recoil: frac         user takes frac of damage dealt
  //   tribe: 0|1|2         flavour affinity used when generating learnsets (not a battle effect)
  // ---------------------------------------------------------------------------------------------
  var M = function (key, name, cls, power, acc, cool, effect, tribe, signature) {
    return { key: key, name: name, cls: cls, power: power, acc: acc, cool: cool, effect: effect || null, tribe: tribe == null ? null : tribe, signature: !!signature };
  };
  D.MOVES = [
    // MAGIC 0-19
    M('hex_ping', 'HEX PING', 'magic', 40, 100, 0, null, 2),
    M('static_curse', 'STATIC CURSE', 'magic', 55, 95, 0, { stun: 0.1 }, 2),
    M('null_whisper', 'NULL WHISPER', 'magic', 0, 100, 1, { debuff: { stat: 'atk', n: 1 } }, 2),
    M('soul_leech', 'SOUL LEECH', 'magic', 60, 95, 1, { drain: 0.5 }, 1),
    M('glitch_hymn', 'GLITCH HYMN', 'magic', 75, 90, 1, null, 2),
    M('phantom_lash', 'PHANTOM LASH', 'magic', 45, 100, 0, { first: true }, 2),
    M('ward_sigil', 'WARD SIGIL', 'magic', 0, 100, 2, { shield: 2 }, null),
    M('spore_psalm', 'SPORE PSALM', 'magic', 45, 95, 1, { corrode: 0.5 }, 1),
    M('mind_rot', 'MIND ROT', 'magic', 65, 90, 1, { debuff: { stat: 'spd', n: 1, chance: 0.3 } }, 1),
    M('black_mass', 'BLACK MASS', 'magic', 95, 85, 2, null, 2),
    M('cathode_scream', 'CATHODE SCREAM', 'magic', 80, 90, 2, { stun: 0.2 }, 0),
    M('dead_signal', 'DEAD SIGNAL', 'magic', 110, 80, 2, null, 2),
    M('echo_curse', 'ECHO CURSE', 'magic', 20, 95, 1, { hits: [2, 5] }, 2),
    M('void_gaze', 'VOID GAZE', 'magic', 0, 95, 1, { debuff: { stat: 'def', n: 2 } }, 2),
    M('ritual_reboot', 'RITUAL REBOOT', 'magic', 0, 100, 2, { heal: 0.4 }, null),
    M('wraith_feed', 'WRAITH FEED', 'magic', 40, 100, 0, { drain: 0.5 }, 2),
    M('sigil_burn', 'SIGIL BURN', 'magic', 60, 95, 1, { corrode: 0.3 }, 0),
    M('aether_spike', 'AETHER SPIKE', 'magic', 70, 95, 1, { crit: 0.2 }, null),
    M('malware_omen', 'MALWARE OMEN', 'magic', 0, 90, 1, { corrode: 1 }, 1),
    M('ghost_protocol', 'GHOST PROTOCOL', 'magic', 120, 80, 2, null, 2),
    // TECH 20-39
    M('jab_script', 'JAB SCRIPT', 'tech', 40, 100, 0, null, 0),
    M('taser_patch', 'TASER PATCH', 'tech', 50, 95, 0, { stun: 0.15 }, 0),
    M('overclock', 'OVERCLOCK', 'tech', 0, 100, 1, { buff: { stat: 'spd', n: 2 } }, 0),
    M('rail_tap', 'RAIL TAP', 'tech', 30, 95, 1, { hits: [2, 3] }, 0),
    M('firewall', 'FIREWALL', 'tech', 0, 100, 2, { shield: 2 }, null),
    M('acid_injector', 'ACID INJECTOR', 'tech', 55, 95, 1, { corrode: 0.5 }, 1),
    M('laser_grid', 'LASER GRID', 'tech', 70, 90, 1, null, 0),
    M('nanite_swarm', 'NANITE SWARM', 'tech', 18, 95, 1, { hits: [2, 5] }, 0),
    M('emp_burst', 'EMP BURST', 'tech', 80, 90, 2, { stun: 0.25 }, 2),
    M('debug_strike', 'DEBUG STRIKE', 'tech', 60, 100, 1, { crit: 0.2 }, 2),
    M('siphon_cable', 'SIPHON CABLE', 'tech', 60, 95, 1, { drain: 0.5 }, 1),
    M('target_lock', 'TARGET LOCK', 'tech', 0, 100, 2, { buff: { stat: 'atk', n: 2 } }, null),
    M('ddos', 'DDOS', 'tech', 15, 90, 2, { hits: [3, 5] }, 2),
    M('patch_job', 'PATCH JOB', 'tech', 0, 100, 2, { heal: 0.35, cleanse: true }, null),
    M('tracer_round', 'TRACER ROUND', 'tech', 45, 100, 0, { first: true }, 0),
    M('plasma_cutter', 'PLASMA CUTTER', 'tech', 90, 85, 2, null, 0),
    M('bitrot_beam', 'BITROT BEAM', 'tech', 65, 90, 1, { debuff: { stat: 'def', n: 1, chance: 0.3 } }, 1),
    M('servo_kick', 'SERVO KICK', 'tech', 55, 100, 0, null, 0),
    M('zero_day', 'ZERO DAY', 'tech', 120, 75, 2, null, 2),
    M('coolant_spray', 'COOLANT SPRAY', 'tech', 0, 100, 1, { debuff: { stat: 'spd', n: 2 } }, 0),
    // POWER 40-59
    M('rust_bite', 'RUST BITE', 'power', 40, 100, 0, null, 0),
    M('scrap_slam', 'SCRAP SLAM', 'power', 60, 95, 0, null, 0),
    M('gutpunch', 'GUTPUNCH', 'power', 50, 100, 0, { debuff: { stat: 'def', n: 1, chance: 0.2 } }, 1),
    M('piston_rush', 'PISTON RUSH', 'power', 70, 90, 1, null, 0),
    M('rage_cycle', 'RAGE CYCLE', 'power', 0, 100, 2, { buff: { stat: 'atk', n: 2 } }, null),
    M('bile_spew', 'BILE SPEW', 'power', 55, 90, 1, { corrode: 0.4 }, 1),
    M('hook_chain', 'HOOK CHAIN', 'power', 25, 95, 1, { hits: [2, 4] }, 0),
    M('iron_hide', 'IRON HIDE', 'power', 0, 100, 2, { buff: { stat: 'def', n: 2 } }, 0),
    M('skull_crack', 'SKULL CRACK', 'power', 85, 85, 2, { stun: 0.2 }, null),
    M('maul', 'MAUL', 'power', 95, 85, 2, { recoil: 0.25 }, 1),
    M('chomp_frenzy', 'CHOMP FRENZY', 'power', 20, 95, 1, { hits: [2, 5] }, 1),
    M('gore_drill', 'GORE DRILL', 'power', 75, 90, 1, { crit: 0.2 }, 0),
    M('wreck_charge', 'WRECK CHARGE', 'power', 110, 80, 2, { recoil: 0.33 }, 0),
    M('feast', 'FEAST', 'power', 45, 100, 1, { drain: 0.5 }, 1),
    M('quick_shiv', 'QUICK SHIV', 'power', 40, 100, 0, { first: true }, 2),
    M('sludge_hammer', 'SLUDGE HAMMER', 'power', 65, 95, 1, { corrode: 0.3 }, 1),
    M('roar', 'ROAR', 'power', 0, 100, 1, { debuff: { stat: 'atk', n: 2 } }, null),
    M('brace', 'BRACE', 'power', 0, 100, 2, { shield: 2 }, null),
    M('crusher_claw', 'CRUSHER CLAW', 'power', 80, 90, 1, null, null),
    M('meltdown', 'MELTDOWN', 'power', 130, 75, 2, { recoil: 0.4 }, 2),
    // specials
    M('flail', 'FLAIL', 'power', 30, 100, 0, { recoil: 0.25 }, null),          // 60: used automatically if nothing else is usable
    M('goat_exe', 'GOAT_OS.EXE', 'magic', 100, 95, 2, { stun: 0.3 }, null),      // 61: SCRAPWIRE signature
    // roster-150 additions (62-69 general, 70-74 signatures)
    M('tetanus_fang', 'TETANUS FANG', 'power', 50, 100, 0, { corrode: 0.25 }, 0),
    M('scrap_storm', 'SCRAP STORM', 'power', 22, 95, 1, { hits: [2, 4] }, 0),
    M('sewer_surge', 'SEWER SURGE', 'power', 80, 90, 1, { corrode: 0.2 }, 1),
    M('necro_pulse', 'NECRO PULSE', 'magic', 65, 95, 1, { drain: 0.3 }, 1),
    M('packet_storm', 'PACKET STORM', 'tech', 70, 95, 1, { stun: 0.1 }, 2),
    M('null_pointer', 'NULL POINTER', 'tech', 45, 100, 0, { crit: 0.3 }, 2),
    M('hex_shield', 'HEX SHIELD', 'magic', 0, 100, 2, { shield: 2, heal: 0.15 }, null),
    M('adrenal_spike', 'ADRENAL SPIKE', 'power', 0, 100, 2, { buff: { stat: 'atk', n: 1 }, heal: 0.2 }, null),
    M('iron_jaws', 'IRON JAWS', 'power', 120, 100, 2, { stun: 0.3 }, null, true),            // 70: MEGA IRONMAW
    M('lightning_surgery', 'LIGHTNING SURGERY', 'tech', 100, 95, 2, { drain: 0.5 }, null, true), // 71: MEGA FRANKENKONG
    M('nub_tail_fury', 'NUB TAIL FURY', 'tech', 25, 100, 2, { hits: [3, 6], crit: 0.2 }, null, true), // 72: MEGA CATASTROFE
    M('root_kill', 'ROOT KILL', 'magic', 140, 95, 2, { stun: 0.3 }, null, true),             // 73: MEGA SCRAPWIRE
    M('blue_screen', 'BLUE SCREEN', 'power', 130, 90, 2, { stun: 0.5 }, null, true)          // 74: #145 NULLKING
  ];
  D.MOVES.forEach(function (m, i) { m.id = i; });
  D.FLAIL = 60;

  // ---------------------------------------------------------------------------------------------
  // ABILITIES (passive). `key` is what the battle engine checks.
  // ---------------------------------------------------------------------------------------------
  var A = function (key, name, desc) { return { key: key, name: name, desc: desc }; };
  D.ABILITIES = [
    A('rustproof', 'RUSTPROOF', 'immune to corrode'),
    A('feral', 'FERAL', '+50% damage when below 1/3 hp'),
    A('thick_plate', 'THICK PLATE', 'takes 15% less damage'),
    A('static_skin', 'STATIC SKIN', '20% chance to stun whoever hits it'),
    A('leech_spores', 'LEECH SPORES', 'heals 1/16 hp every turn'),
    A('quickboot', 'QUICKBOOT', 'always acts first on its first turn out'),
    A('overclocked', 'OVERCLOCKED', '+15% speed'),
    A('glass_cannon', 'GLASS CANNON', '+25% damage dealt, +15% damage taken'),
    A('toxic_blood', 'TOXIC BLOOD', '25% chance to corrode whoever hits it'),
    A('ghost_step', 'GHOST STEP', '12% chance to phase through attacks'),
    A('iron_will', 'IRON WILL', 'immune to stun'),
    A('scavenger', 'SCAVENGER', 'heals 25% hp when it knocks out a foe'),
    A('crit_eye', 'CRIT EYE', 'double critical-hit chance'),
    A('regrowth', 'REGROWTH', 'heals 1/3 hp when switched out'),
    A('sturdy_core', 'STURDY CORE', 'survives a knockout hit from full hp with 1 hp'),
    A('corrosive', 'CORROSIVE', 'its corrode bites twice as hard'),
    A('nullfield', 'NULLFIELD', 'stat drops from foes fail'),
    A('berserk', 'BERSERK', 'getting hit may raise atk'),
    A('magic_ward', 'MAGIC WARD', 'takes 25% less from magic'),
    A('tech_ward', 'TECH WARD', 'takes 25% less from tech'),
    A('power_ward', 'POWER WARD', 'takes 25% less from power'),
    A('amp_magic', 'AMP: MAGIC', '+20% magic damage'),
    A('amp_tech', 'AMP: TECH', '+20% tech damage'),
    A('amp_power', 'AMP: POWER', '+20% power damage'),
    A('swarm', 'SWARM', 'multi-hit moves always hit the most times'),
    A('vampiric', 'VAMPIRIC', 'every hit drains 15%; drain moves heal double'),
    A('intimidate', 'INTIMIDATE', 'lowers the foe\'s atk when it enters'),
    A('cold_boot', 'COLD BOOT', 'its first attack each battle hits 50% harder'),
    A('adaptive', 'ADAPTIVE', 'class disadvantage hurts less (×0.85)'),
    A('last_stand', 'LAST STAND', '+30% damage when it is the last one standing'),
    A('goat_protocol', 'GOAT PROTOCOL', 'boots with +1 to every stat; immune to stun and corrode'),
    // roster-150 signatures
    A('bear_trap', 'BEAR TRAP', 'its attacks never miss and hit 20% harder'),
    A('reanimate', 'REANIMATE', 'once per battle, a knockout blow leaves it at 50% hp instead'),
    A('nine_lives', 'NINE LIVES', 'always acts first; 25% chance to phase through attacks'),
    A('root_access', 'ROOT ACCESS', 'boots with +2 to every stat; immune to stun and corrode; leeches the foe each turn'),
    A('kernel_panic', 'KERNEL PANIC', 'the foe loses 1 atk, def and spd when it enters; immune to stun')
  ];
  D.ABILITIES.forEach(function (a, i) { a.id = i; });
  D.ABIL = {}; D.ABILITIES.forEach(function (a) { D.ABIL[a.key] = a.id; });
  D.MOVE = {}; D.MOVES.forEach(function (m) { D.MOVE[m.key] = m.id; });

  // ---------------------------------------------------------------------------------------------
  // ITEMS (string ids). price = scrap cost in the shop (0 = not sold). drop = weight in scan/loot tables.
  // ---------------------------------------------------------------------------------------------
  var I = function (id, name, kind, desc, price, drop, extra) {
    var o = { id: id, name: name, kind: kind, desc: desc, price: price, drop: drop };
    for (var k in extra) o[k] = extra[k];
    return o;
  };
  var ITEM_LIST = [
    I('scrap_snack', 'SCRAP SNACK', 'food', 'stale protein bar. -30 hunger', 10, 30, { food: 30, mood: 5 }),
    I('synth_meat', 'SYNTH MEAT', 'food', 'vat-grown, still twitching. -60 hunger, +mood', 25, 16, { food: 60, mood: 12 }),
    I('glow_jelly', 'GLOW JELLY', 'food', 'radioactive dessert. +30 mood', 30, 10, { food: 20, mood: 30 }),
    I('battery_acid', 'BATTERY ACID', 'food', 'a fizzy drink for beasts. -40 hunger, +20 mood', 35, 8, { food: 40, mood: 20 }),
    I('patch_kit', 'PATCH KIT', 'potion', 'restores 40% hp', 20, 26, { heal: 0.4 }),
    I('med_injector', 'MED INJECTOR', 'potion', 'restores 75% hp', 45, 12, { heal: 0.75 }),
    I('full_reboot', 'FULL REBOOT', 'potion', 'full hp, cures corrode and stun', 90, 4, { heal: 1, cleanse: true }),
    I('revive_shard', 'REVIVE SHARD', 'potion', 'brings a knocked-out beast back at 50% hp', 80, 5, { revive: 0.5 }),
    I('team_flush', 'TEAM FLUSH', 'potion', 'restores 50% hp to the whole team', 120, 3, { heal: 0.5, team: true }),
    I('atk_chip', 'ATK CHIP', 'chip', 'training chip: +3 atk training', 60, 4, { stat: 'atk', pts: 3 }),
    I('def_chip', 'DEF CHIP', 'chip', 'training chip: +3 def training', 60, 4, { stat: 'def', pts: 3 }),
    I('spd_chip', 'SPD CHIP', 'chip', 'training chip: +3 spd training', 60, 4, { stat: 'spd', pts: 3 }),
    I('hp_chip', 'HP CHIP', 'chip', 'training chip: +3 hp training', 60, 4, { stat: 'hp', pts: 3 }),
    I('xp_chip', 'XP CHIP', 'chip', 'raw experience. +250 xp', 75, 5, { xp: 250 }),
    I('rust_shackle', 'RUST SHACKLE', 'shackle', 'a cheap capture shackle (×1.5)', 15, 22, { mult: 1.5 }),
    I('chrome_shackle', 'CHROME SHACKLE', 'shackle', 'a good capture shackle (×2.2)', 40, 9, { mult: 2.2 }),
    I('black_ice_shackle', 'BLACK ICE SHACKLE', 'shackle', 'military-grade capture shackle (×3.5)', 110, 2, { mult: 3.5 }),
    I('null_shackle', 'NULL SHACKLE', 'shackle', 'never fails. never.', 0, 0.3, { mult: 999 }),
    I('splice_gel', 'SPLICE GEL', 'catalyst', 'breeding costs half the scrap', 50, 4, { catalyst: 'cheap' }),
    I('prism_catalyst', 'PRISM CATALYST', 'catalyst', 'breeding: special ×3, holo ×3', 0, 1.2, { catalyst: 'prism' }),
    I('mutagen', 'MUTAGEN', 'catalyst', 'breeding: child may be any line of either tribe', 70, 2, { catalyst: 'mutagen' }),
    I('twin_catalyst', 'TWIN CATALYST', 'catalyst', 'breeding: child inherits a move from both parents', 70, 2, { catalyst: 'twin' }),
    I('rust_key', 'RUST KEY', 'key', 'evolution key for top-tier RUST lines', 0, 0.8, { tribe: 0 }),
    I('rot_key', 'ROT KEY', 'key', 'evolution key for top-tier ROT lines', 0, 0.8, { tribe: 1 }),
    I('void_key', 'VOID KEY', 'key', 'evolution key for top-tier VOID lines', 0, 0.8, { tribe: 2 }),
    I('signal_key', 'SIGNAL KEY', 'key', 'evolution key for a few odd two-stage beasts', 0, 0.8, { tribe: null }),
    I('mega_shard', 'MEGA SHARD', 'key', 'a splinter of the root code. a lv45+ beast with high mood may break its limits', 0, 0, { mega: true })
  ];
  D.ITEMS = {};
  ITEM_LIST.forEach(function (it) { D.ITEMS[it.id] = it; });
  D.ITEM_IDS = ITEM_LIST.map(function (it) { return it.id; });
  D.SHOP = ITEM_LIST.filter(function (it) { return it.price > 0; }).map(function (it) { return it.id; });

  // ---------------------------------------------------------------------------------------------
  // LINES (from art/CONCEPTS.md). [names, cls, lineRarity 1..3, profile, [normalAbility, specialAbility], plan, blurbs]
  // profile = stat weights hp/atk/def/spd. Lines with lineRarity 3 need their tribe key for the final stage.
  // ---------------------------------------------------------------------------------------------
  var P = {
    bal: [1, 1, 1, 1], tank: [1.3, 0.8, 1.3, 0.6], wall: [1.1, 0.7, 1.5, 0.7], bruiser: [1.25, 1.2, 0.9, 0.65],
    striker: [0.85, 1.35, 0.8, 1.0], speed: [0.8, 1.05, 0.75, 1.4], glass: [0.75, 1.45, 0.7, 1.1], hp: [1.5, 1, 0.9, 0.6]
  };
  var L = function (names, cls, r, prof, ab, plan, blurbs) {
    return { names: names, cls: cls, r: r, prof: P[prof], ab: ab, plan: plan, blurbs: blurbs };
  };
  var LINES = [
    // ---- RUST ----
    L(['BOLTPUP', 'BOLTHOUND', 'IRONMAW'], 'power', 1, 'bruiser', ['intimidate', 'feral'], 'quadruped', [
      'a scrap-metal pup with a bolt for a nose. guards anything you leave on the floor.',
      'its padlock collar has never been opened. nobody knows who has the key.',
      'its bear-trap jaw snaps shut at 900 psi. it does not let go. ever.']),
    L(['COGMITE', 'COGSHELL', 'JUGGERNITE'], 'tech', 1, 'wall', ['thick_plate', 'sturdy_core'], 'insect', [
      'a tick with a spinning gear for a shell. clings to warm machinery and sips the oil.',
      'its shell gear grinds faster when threatened. the noise alone cracks teeth.',
      'a tank-beetle with a drill horn. it bores through bank vaults for fun.']),
    L(['SPARKIT', 'AMPGNAW', 'TESLARAT'], 'tech', 1, 'speed', ['static_skin', 'overclocked'], 'quadruped', [
      'gnaws through power cables for the tingle. its whiskers are live wire.',
      'blackouts in the lower city are usually a nest of these. they chew the grid.',
      'so charged it crackles with arcs. touching one resets your pacemaker.']),
    L(['RIVETCALF', 'RIVETHORN', 'RHINOCLAD'], 'power', 2, 'tank', ['thick_plate', 'berserk'], 'quadruped', [
      'a riveted iron calf. it headbutts parked cars to say hello.',
      'grows a girder for a horn. leaves dents in buildings it does not like.',
      'an armoured rhino with exhaust stacks. when it charges the street goes dark with smoke.']),
    L(['CHROMCHICK', 'CHROMECROW', 'OMENWING'], 'magic', 1, 'speed', ['ghost_step', 'crit_eye'], 'avian', [
      'a chrome drone-chick. it cheeps in packet loss.',
      'broadcasts bad omens on every frequency. if it lands near you, back up your data.',
      'four wings and an antenna crest. its forecast is always the same: doom.']),
    L(['SAWFRY', 'SAWFIN', 'BUZZMAW'], 'power', 2, 'striker', ['amp_power', 'crit_eye'], 'fish', [
      'floats through the smog with a tiny saw for a fin. it hums like a dentist.',
      'its saw fin spins at 6000 rpm. drainage workers wear chainmail because of it.',
      'a flying shark with saw-blade jaws. you hear it before it bisects you.']),
    L(['TINKLING', 'TINKNIGHT', 'CHROMURAI'], 'tech', 3, 'bal', ['cold_boot', 'adaptive'], 'biped', [
      'a wind-up tin soldier. if the key on its back stops turning, it panics.',
      'it swore an oath to a toy shop that burned down. it still guards the ashes.',
      'a mech samurai with a visor blade. it winds its own key now. it serves no one.']),
    L(['SCRAPLING', 'JUNKHULK', 'LANDFILLOSAUR'], 'power', 1, 'hp', ['rustproof', 'regrowth'], 'biped', [
      'a living trash heap with a tv for a face. it plays static when it is happy.',
      'a hulking dump golem. it gets bigger every bin night.',
      'a walking landfill. whole neighbourhoods have vanished into it. some still have wifi.']),
    L(['FUSELIGHT', 'FUSEWISP', 'HEXLANTERN'], 'magic', 2, 'glass', ['amp_magic', 'glass_cannon'], 'floating', [
      'a haunted fuse-box lantern. the spark inside wants out.',
      'the spark-spirit has learned to talk. it only says your name.',
      'its white-hot flame burns memories, not wood. stare too long and forget your mother.']),
    L(['BORELET', 'DRILLMOLE', 'TUNNELTYRANT'], 'tech', 2, 'bruiser', ['amp_tech', 'quickboot'], 'quadruped', [
      'a blind mole with a drill-bit nose. it finds you by your phone\'s heat.',
      'digs a kilometre a night. most subway lines started as its tunnels.',
      'lord of the undercity. the ground shakes when it is hungry, and it is always hungry.']),
    L(['COILET', 'COILWYRM', 'TESLAGON'], 'magic', 3, 'bal', ['static_skin', 'last_stand'], 'serpent', [
      'a copper-coil snake that hums at 50 hz. it sleeps wrapped round transformers.',
      'its coils store a city block of charge. it lets it out all at once.',
      'a tesla-coil dragon with arc wings. lightning is just it clearing its throat.']),
    // ---- ROT ----
    L(['SPORELET', 'SPOREMAW', 'MYCELORD'], 'magic', 1, 'bal', ['leech_spores', 'corrosive'], 'blob', [
      'a toadstool sprout with a grin under its cap. do not eat it. it will eat you back.',
      'grew legs and a taste for the living. its spores itch for weeks.',
      'a fungal lord with a spore crown. every mushroom in the sewer obeys it.']),
    L(['GATORGRUB', 'SEWERGATOR', 'CLOACODILE'], 'power', 1, 'bruiser', ['power_ward', 'feral'], 'quadruped', [
      'a pale gator hatchling flushed down the drain. it remembers who did it.',
      'pipes grow out of its spine. it hunts by the vibration of your footsteps on the grate.',
      'its jaw is a broken storm grate. it has eaten three maintenance crews and a van.']),
    L(['LEECHLING', 'BLOODLEECH', 'HEMOWYRM'], 'tech', 2, 'hp', ['vampiric', 'regrowth'], 'serpent', [
      'a leech with a ring of tiny teeth. it latches on and hums contentedly.',
      'drinks a litre a day. black-market clinics farm them for "transfusions".',
      'a coiled blood-worm threaded with iv tubes. it is never, ever full.']),
    L(['MAGGIT', 'PLAGUEFLY', 'BEELZEBUZZ'], 'magic', 2, 'speed', ['swarm', 'toxic_blood'], 'insect', [
      'a fat grub that lives in old takeaway boxes. it is always chewing.',
      'a giant housefly with red compound eyes. it sees you from eight thousand angles.',
      'the crowned lord of flies. where it lands, things rot in minutes.']),
    L(['PUSTADPOLE', 'BLOATOAD', 'PUSTULORD'], 'power', 1, 'tank', ['toxic_blood', 'sturdy_core'], 'blob', [
      'a tadpole covered in tiny glowing boils. it pops when it is excited.',
      'a swollen pustule toad. if it burps, evacuate the street.',
      'a throne-sized toad of glowing boils. it sits on sewage outflows like a king.']),
    L(['GLOOP', 'SLUDGEMAW', 'MAWLSTROM'], 'power', 1, 'hp', ['corrosive', 'nullfield'], 'blob', [
      'living sewer sludge with too many eyes. it blinks out of rhythm.',
      'it swallows anything left in the gutter. bikes. shoes. owners.',
      'a dripping mountain of mouths. they all talk at once. none of it is nice.']),
    L(['LABCHIMP', 'STITCHAPE', 'FRANKENKONG'], 'tech', 3, 'bruiser', ['berserk', 'adaptive'], 'biped', [
      'escaped from a lab with stitches and an iv bag. it hates white coats.',
      'more stitch than ape now. the green serum keeps it angry and alive.',
      'a hulking patched gorilla bolted together from failed experiments. it came back for the scientists.']),
    L(['GRISTLET', 'VULTUROT', 'CARRIONOIR'], 'magic', 1, 'striker', ['scavenger', 'intimidate'], 'avian', [
      'a bald rot-vulture chick. it waits by hospital bins.',
      'you can see its ribs. it can see yours, and it is patient.',
      'a skull-headed carrion omen. it circles the dying before they know.']),
    L(['WEBMITE', 'ROTSPINNER', 'BROODMOTHER'], 'tech', 2, 'striker', ['corrosive', 'swarm'], 'insect', [
      'a spider with an egg-sac belly. the sac twitches.',
      'spins webs of rotten silk across stairwells. the silk dissolves skin.',
      'carries glowing babies on her back. there are always more babies.']),
    L(['MOSSPIGLET', 'BLIGHTBOAR', 'GOREHOG'], 'power', 2, 'bruiser', ['feral', 'leech_spores'], 'quadruped', [
      'a warthog piglet overgrown with fungus. it snuffles for rot truffles.',
      'mossy back, blighted tusks. it charges anything that smells clean.',
      'tusks like crowbars and a back ridge of moss. it tills streets into compost.']),
    L(['OCULITE', 'EYESORE', 'OMNIOCULUS'], 'magic', 3, 'glass', ['magic_ward', 'nullfield'], 'floating', [
      'a floating eyeball trailing nerve-tentacles. it never blinks.',
      'it watches through walls. security firms pay a fortune for one.',
      'a cluster of eyes around a giant one. it has seen everything you have ever done.']),
    // ---- VOID ----
    L(['GLITCHKIT', 'GLITCHCAT', 'CATASTROFE'], 'tech', 3, 'speed', ['ghost_step', 'sturdy_core'], 'quadruped', [
      'a tuxedo kitten, partly corrupted pixels, with a little nub tail. it purrs in 8-bit.',
      'it phases through walls to sit on your keyboard. the nub tail twitches when it lags.',
      'it splits into ghost copies of itself. only one is real. it is always the one behind you.']),
    L(['STATICLET', 'PHANTASMODEM', 'WRAITHERNET'], 'magic', 1, 'bal', ['static_skin', 'magic_ward'], 'floating', [
      'a sheet-ghost made of tv static. it shushes you with white noise.',
      'it screams in dial-up. old routers wake up when it passes.',
      'it haunts the whole network. every buffering wheel is it, thinking.']),
    L(['MOTHBIT', 'LUMOTH', 'MOTHMANCER'], 'magic', 1, 'speed', ['amp_magic', 'overclocked'], 'insect', [
      'a pixel moth drawn to screens. it bumps into your phone at night.',
      'its wings glow cyan. people who follow the glow wake up somewhere else.',
      'eye-patterned wings. when they open, the eyes look back.']),
    L(['PINGELLY', 'SIGNELLY', 'BROADCASTOPUS'], 'tech', 2, 'bal', ['static_skin', 'amp_tech'], 'floating', [
      'a jellyfish that floats on wifi. it gets dizzy in dead zones.',
      'its bell shows signal bars. full bars means it is about to sting.',
      'tentacles of cable, a bell full of signal. it broadcasts on every channel at once.']),
    L(['NULLPUP', 'NULLHOUND', 'VOIDFANG'], 'power', 1, 'striker', ['intimidate', 'glass_cannon'], 'quadruped', [
      'a faceless shadow pup. just a grin and one eye. it follows you home.',
      'it eats light. streetlamps go out one by one where it hunts.',
      'its mane is cracked space. look into it and something looks out.']),
    L(['GLYPHLING', 'SIGILITH', 'MONOLITH'], 'magic', 2, 'wall', ['nullfield', 'magic_ward'], 'floating', [
      'a floating rune stone with one eye. it hums in a key that makes dogs howl.',
      'its runes rewrite whatever they touch. mostly into screaming.',
      'a humming black obelisk. empires were built round its signal. all of them fell.']),
    L(['HEXKID', 'HEXMONK', 'HEXARCH'], 'magic', 2, 'glass', ['amp_magic', 'cold_boot'], 'biped', [
      'a hooded code-cultist kid with a glowing mask. it chants passwords.',
      'it meditates on corrupted scripture until its mask burns cyan.',
      'floats under a halo of glyphs. the cult of the void answers only to it.']),
    L(['BYTESNAKE', 'DATAWYRM', 'OUROBOREX'], 'tech', 1, 'bal', ['amp_tech', 'regrowth'], 'serpent', [
      'a pixel snake made of data blocks. it grows a block per byte it eats.',
      'it slithers through cables and swallows whole databases.',
      'a horned wyrm eating its own tail. an infinite loop with teeth.']),
    L(['PINGBAT', 'ECHOBAT', 'NOCTIVOX'], 'tech', 1, 'speed', ['quickboot', 'vampiric'], 'avian', [
      'a bat with speaker-cone ears. it sees by pinging. ping. ping. ping.',
      'its sonar screech shatters screens. colonies roost in dead cell towers.',
      'the voice of the night. one shriek and every device in the block reboots.']),
    L(['VOXEL', 'VOXBRUTE', 'POLYGOD'], 'power', 2, 'tank', ['iron_will', 'last_stand'], 'biped', [
      'a blocky low-poly cube creature. it renders at 4 fps when sad.',
      'a brute made of floating cubes. hit it and the cubes come back angrier.',
      'it believes it made the world out of polygons. it may be right.']),
    L(['GLIMP', 'HEXDEVIL', 'DAEMONROOT'], 'power', 3, 'striker', ['glass_cannon', 'berserk'], 'biped', [
      'a little imp process that runs in the background. it giggles at your errors.',
      'it forked itself into a horned devil. kill -9 does nothing.',
      'a root daemon with a pitchfork tail. it has admin over everything. including you.'])
  ];
  D.LINES = LINES;

  // ---------------------------------------------------------------------------------------------
  // Learnset generation (deterministic, from class/tribe/line). Uses CB.rng if present, else a local LCG.
  // ---------------------------------------------------------------------------------------------
  function localRng(seed) {
    var s = seed >>> 0 || 1;
    var f = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    return f;
  }
  function special(m) { return m.id === 60 || m.id === 61 || m.signature; }
  function tierOf(m) {
    if (special(m)) return -1;
    if (m.power === 0) return 's';
    if (m.cool === 0) return 0;
    var eff = m.power * (m.effect && m.effect.hits ? (m.effect.hits[0] + m.effect.hits[1]) / 2 : 1);
    return eff >= 85 ? 2 : 1;
  }
  D.moveTier = tierOf;
  var OTHER = { magic: ['tech', 'power'], tech: ['power', 'magic'], power: ['magic', 'tech'] };

  // learnset of `levels.length` moves (≤10) for a line, deterministic from a seed index, class and tribe
  function buildLearn(seedIdx, tribe, cls, levels) {
    levels = levels || D.LEARN_LEVELS;
    var r = localRng(0x9e37 + seedIdx * 7919);
    var used = {};
    var off = OTHER[cls];
    var recipe = [
      { c: cls, t: 0 }, { c: 'any', t: 's' }, { c: cls, t: 1 }, { c: off[(seedIdx) % 2], t: 0 }, { c: cls, t: 1 },
      { c: 'any', t: 's' }, { c: off[(seedIdx + 1) % 2], t: 1 }, { c: cls, t: 2 }, { c: 'any', t: 1 }, { c: cls, t: 2 }
    ];
    if (levels.length < 10) recipe = recipe.slice(0, levels.length - 1).concat([recipe[9]]);
    var out = [];
    recipe.forEach(function (slot, k) {
      var cands = D.MOVES.filter(function (m) {
        if (used[m.id] || special(m)) return false;
        if (slot.c !== 'any' && m.cls !== slot.c) return false;
        return tierOf(m) === slot.t;
      });
      if (!cands.length) cands = D.MOVES.filter(function (m) { return !used[m.id] && !special(m) && (slot.c === 'any' || m.cls === slot.c); });
      var w = cands.map(function (m) { return m.tribe === tribe ? 3 : (m.tribe == null ? 1.5 : 1); });
      var tot = w.reduce(function (x, y) { return x + y; }, 0), x = r() * tot, pick = cands[cands.length - 1];
      for (var i = 0; i < cands.length; i++) { x -= w[i]; if (x < 0) { pick = cands[i]; break; } }
      used[pick.id] = 1;
      out.push([levels[k], pick.id]);
    });
    return out;
  }

  // ---------------------------------------------------------------------------------------------
  // SPECIES — every species carries explicit fields; NOTHING may derive tribe/line/stage from the id.
  //   {id, name, tribe, line (index within its tribe), lineId (global line index), stage (0-based form in its line),
  //    stages (forms in the line, megas not counted), baseForm (id of the line's first form), prev, evolve:{at,to,item?}|null,
  //    mega (id of its secret mega form)|null, isMega, megaOf, secret, mythic, scan (can appear from scans/eggs),
  //    cls, rarity, base:{hp,atk,def,spd}, learn, abilities, blurb, plan}
  // ---------------------------------------------------------------------------------------------
  D.DEX_SIZE = 150;
  D.MEGA_LEVEL = 45;
  D.MEGA_MOOD = 70;
  D.MEGA_MULT = 1.25;
  D.TWO_STAGE_EVOLVE_AT = 22;
  var STAGE_TOTAL = [210, 320, 430];
  var KEYS = ['rust_key', 'rot_key', 'void_key'];
  D.SPECIES = [];
  var lineSeq = 0;
  function statsFor(total, prof) {
    var wsum = prof[0] + prof[1] + prof[2] + prof[3], base = {};
    D.STATS.forEach(function (st, i) { base[st] = Math.round(total * prof[i] / wsum); });
    return base;
  }
  function put(sp) {
    var def = { evolve: null, mega: null, isMega: false, megaOf: null, secret: false, mythic: false, scan: true, prev: null };
    for (var k in def) if (!(k in sp)) sp[k] = def[k];
    D.SPECIES[sp.id] = sp;
    return sp;
  }

  // frozen ids of the original 33 three-stage lines, in LINES order (RUST, ROT, VOID)
  var IDS_3STAGE = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23], [24, 25, 26], [27, 28, 29], [30, 31, 32],
    [33, 34, 35], [36, 37, 38], [39, 40, 41], [42, 43, 44], [45, 46, 47], [48, 49, 50], [51, 52, 53], [54, 55, 56], [57, 58, 59], [60, 61, 62], [63, 64, 65],
    [66, 67, 68], [69, 70, 71], [72, 73, 74], [75, 76, 77], [78, 79, 80], [81, 82, 83], [84, 85, 86], [87, 88, 89], [90, 91, 92], [93, 94, 95], [96, 97, 98]
  ];
  // ---- 0-98: the original 33 three-stage lines (ids frozen) ----
  LINES.forEach(function (ln, li) {
    var tribe = li < 11 ? 0 : li < 22 ? 1 : 2, line = li - tribe * 11, lineId = lineSeq++;   // LINES is grouped 11 per tribe
    var learnAll = buildLearn(li, tribe, ln.cls);
    var ids = IDS_3STAGE[li];
    for (var stage = 0; stage < 3; stage++) {
      var id = ids[stage], rarity = Math.min(5, ln.r + stage);
      var evolve = null;
      if (stage < 2) {
        evolve = { at: D.EVOLVE_AT[stage], to: ids[stage + 1] };
        if (stage === 1 && ln.r === 3) evolve.item = KEYS[tribe];
      }
      put({
        id: id, name: ln.names[stage], tribe: tribe, line: line, lineId: lineId, stage: stage, stages: 3, baseForm: ids[0],
        prev: stage > 0 ? ids[stage - 1] : null, cls: ln.cls, rarity: rarity,
        base: statsFor(STAGE_TOTAL[stage] + 15 * (rarity - 1), ln.prof), learn: learnAll.slice(0, D.STAGE_LEARN_COUNT[stage]),
        abilities: [D.ABIL[ln.ab[0]], D.ABIL[ln.ab[1]]], evolve: evolve, blurb: ln.blurbs[stage], plan: ln.plan
      });
    }
  });
  // ---- 99: SCRAPWIRE ----
  put({
    id: 99, name: 'SCRAPWIRE', tribe: 2, line: 11, lineId: lineSeq++, stage: 0, stages: 1, baseForm: 99, cls: 'magic', rarity: 5,
    secret: true, scan: false,
    base: { hp: 125, atk: 130, def: 110, spd: 125 },
    learn: [[1, D.MOVE.phantom_lash], [1, D.MOVE.wraith_feed], [10, D.MOVE.taser_patch], [20, D.MOVE.ward_sigil],
      [30, D.MOVE.skull_crack], [40, D.MOVE.goat_exe]],
    abilities: [D.ABIL.goat_protocol, D.ABIL.adaptive], plan: 'floating',
    blurb: 'the ghost in goat_os. half bone, half chrome, one eye bleeding. it was here before the code and it will be here after.'
  });

  // ---- 100-123: 12 two-stage lines (evolve at Lv22; `item` lines need a SIGNAL KEY instead) ----
  // names, tribes, classes and body plans from art/CONCEPTS.md "ROSTER 150" (ART); stats/abilities/blurbs by CODE.
  var TWO = [
    // [names, cls, lineRarity, profile, [ability, special ability], plan, [blurb, blurb], tribe, item?]
    [['SCUTTLEBOLT', 'CRABSCRAPPER'], 'power', 1, 'wall', ['thick_plate', 'berserk'], 'crab', [
      'a hubcap crab with spanner claws. it tightens the wheel nuts of parked cars until they scream.',
      'it wears a car door for a shell and grips with one giant bench vice. it never lets go of a grudge, or a leg.'], 0],
    [['RUSTLUG', 'SHELLTANK'], 'tech', 1, 'tank', ['rustproof', 'iron_will'], 'snail', [
      'a slug living in an oil drum. it leaves a slick of black sump oil wherever it naps.',
      'the drum grew treads and a cannon. it crawls at one metre an hour and nobody is brave enough to overtake it.'], 0],
    [['HEXSTING', 'CURSEPION'], 'magic', 2, 'striker', ['amp_magic', 'corrosive'], 'scorpion', [
      'a copper scorpion whose stinger is a glowing glyph plug. one jab and your devices speak in tongues.',
      'it carries rune plates on its back like armour. every sting writes a curse straight into your bloodstream.'], 0, 'signal_key'],
    [['ROOMBUG', 'ROOMBEAST'], 'tech', 1, 'speed', ['quickboot', 'scavenger'], 'robot disc', [
      'a robot vacuum that ate something alive. it still bumps into walls, but now it bites them.',
      'saw wheels, spikes and one mean red eye. it cleans the floor of everything. everything.'], 0],
    [['SNOTLING', 'BOOGRE'], 'power', 1, 'hp', ['regrowth', 'toxic_blood'], 'blob', [
      'a dripping snot blob with a permanent cold. it sneezes and something else grows where it lands.',
      'a hulking ogre whose nose has never stopped running. it wipes it on you. that is the attack.'], 1],
    [['MANTOID', 'SCYTHEMANTIS'], 'tech', 2, 'striker', ['crit_eye', 'feral'], 'mantis', [
      'a rotting mantis with bone-blade arms. it prays over its food before it eats it alive.',
      'skull-headed with twin bone scythes. it harvests the sewer gardens and anyone who tends them.'], 1],
    [['GULPOD', 'HYDRATRAP'], 'magic', 2, 'tank', ['leech_spores', 'vampiric'], 'carnivorous plant', [
      'a pitcher-plant pod that gulps bugs. lately it has been gulping larger bugs. like dogs.',
      'three flytrap heads on one stalk. cut one off and the other two argue over who gets your arm.'], 1],
    [['GILLBERT', 'AXOLOTLORD'], 'tech', 1, 'bal', ['regrowth', 'adaptive'], 'axolotl', [
      'a grinning mutant axolotl with too many frilly gills. it regrows anything. it is still smiling.',
      'six gill-frills and a third eye. it regenerates faster than you can hurt it, and it knows.'], 1],
    [['CURSORLING', 'CLICKREEP'], 'tech', 1, 'speed', ['quickboot', 'amp_tech'], 'cursor', [
      'a mouse pointer that came alive and left the screen. it clicks on things it should not.',
      'a giant white glove-hand crawling on its fingers, an eye in its palm. it double-clicks your face.'], 2],
    [['MASKLET', 'NOHFACE'], 'magic', 2, 'glass', ['ghost_step', 'cold_boot'], 'mask', [
      'a cracked theatre mask floating in static. it laughs when nobody else does.',
      'shadow tendrils and a second face that cries magenta tears. both faces are lying.'], 2, 'signal_key'],
    [['INKLING', 'KRAKENCODE'], 'power', 2, 'bruiser', ['swarm', 'intimidate'], 'octopus', [
      'a void octopus that squirts corrupted pixels. your screen goes black where it has been.',
      'a kraken whose tentacles end in plugs. it jacks into the grid and drags whole servers under.'], 2],
    [['HOPBIT', 'HARECORE'], 'tech', 1, 'speed', ['overclocked', 'ghost_step'], 'rabbit', [
      'an orange glitch rabbit that moves in jump-cuts. blink and it is behind you. blink again and it is gone.',
      'an armoured sprinting hare with a scroll-wheel ear. it outruns its own frame rate.'], 2]
  ];
  var TWO_LEVELS = [1, 5, 9, 14, 19, 22, 28, 36, 44], TWO_BASE_COUNT = 6;
  TWO.forEach(function (t, k) {
    var ids = [100 + 2 * k, 101 + 2 * k], lineId = lineSeq++, tribe = t[7];
    var learnAll = buildLearn(100 + k, tribe, t[1], TWO_LEVELS);
    for (var stage = 0; stage < 2; stage++) {
      var rarity = Math.min(5, t[2] + stage);
      var evolve = stage === 0 ? { at: D.TWO_STAGE_EVOLVE_AT, to: ids[1] } : null;
      if (evolve && t[8]) evolve.item = t[8];
      put({
        id: ids[stage], name: t[0][stage], tribe: tribe, line: 12 + (k % 4), lineId: lineId,
        stage: stage, stages: 2, baseForm: ids[0], prev: stage ? ids[0] : null, cls: t[1], rarity: rarity,
        base: statsFor([230, 390][stage] + 15 * (rarity - 1), P[t[3]]), learn: stage ? learnAll : learnAll.slice(0, TWO_BASE_COUNT),
        abilities: [D.ABIL[t[4][0]], D.ABIL[t[4][1]]], evolve: evolve, blurb: t[6][stage], plan: t[5]
      });
    }
  });

  // ---- 124-144: 21 single-stage species (never evolve). rarity: common 1, uncommon 2, rare 4 (stage-3 strength) ----
  var SINGLE = [
    // [name, cls, rarity, profile, [ability, special ability], plan, blurb, tribe]
    ['TOASTRON', 'magic', 1, 'glass', ['cold_boot', 'amp_magic'], 'object', 'a haunted toaster that fires burnt toast at people it dislikes. it dislikes everyone before breakfast.', 0],
    ['COINGOBBLER', 'power', 1, 'tank', ['scavenger', 'thick_plate'], 'quadruped', 'a rusty piggy bank that eats coins and spits bolts. shake it and it shakes you back.', 0],
    ['SKULLDOZER', 'power', 4, 'tank', ['intimidate', 'last_stand'], 'vehicle', 'a bulldozer with a skull grille and a blade of teeth. it clears land. it clears people off land.', 0],
    ['TICKTOCK', 'magic', 2, 'bal', ['quickboot', 'nullfield'], 'object', 'a cuckoo-clock gremlin. the cuckoo is its tongue. when it strikes midnight, so does it.', 0],
    ['ANCHORHEAD', 'power', 2, 'hp', ['iron_will', 'sturdy_core'], 'diver', 'an old brass diving suit with nothing inside, dragging an anchor up from the harbour. it is looking for its diver.', 0],
    ['BOINGBOT', 'magic', 1, 'speed', ['ghost_step', 'overclocked'], 'spring', 'a spring with a googly-eyed tin head that never stops bouncing. it has been bouncing since 1987.', 0],
    ['SENTRYX', 'tech', 4, 'striker', ['crit_eye', 'amp_tech'], 'turret', 'a one-eyed tripod turret with a laser eye and a radar dish. it has already locked on. it locked on yesterday.', 0],
    ['TRASHPANDA', 'power', 1, 'bruiser', ['scavenger', 'rustproof'], 'quadruped', 'a raccoon with a bin lid for a shield. it will fight you for a chip and it will win.', 1],
    ['CORPSEBLOOM', 'magic', 4, 'tank', ['leech_spores', 'toxic_blood'], 'flower', 'a giant corpse flower with fangs where the pollen should be. the flies are its friends. you are its fertiliser.', 1],
    ['WORMSOUP', 'magic', 1, 'hp', ['regrowth', 'swarm'], 'object', 'a dented can of worms with the worms poking out and arguing. open it and the argument spreads.', 1],
    ['CENTIPUKE', 'power', 2, 'striker', ['toxic_blood', 'swarm'], 'centipede', 'a segmented centipede that drips bile from every one of its hundred legs. it leaves a trail you can smell from orbit.', 1],
    ['PLAGUEDOC', 'tech', 4, 'bal', ['corrosive', 'regrowth'], 'biped', 'a beaked plague doctor with a green lantern and a syringe cane. its cure is worse than the disease. it is the disease.', 1],
    ['BILEBELLY', 'power', 2, 'wall', ['toxic_blood', 'thick_plate'], 'pufferfish', 'a pufferfish swollen with bile, floating through the storm drains. it pops when it is angry. it is always angry.', 1],
    ['HIVEHEAD', 'magic', 2, 'bal', ['swarm', 'leech_spores'], 'hive', 'a dripping beehive with a face, orbited by its swarm. the honey is green and it hums.', 1],
    ['ERR404', 'power', 1, 'striker', ['glass_cannon', 'ghost_step'], 'dead pixel', 'a dead pixel that wandered off your screen. it is a black square with a sad face. it bites.', 2],
    ['POPUPSY', 'magic', 1, 'speed', ['quickboot', 'static_skin'], 'window', 'a pop-up ad that grew fangs on its X button. try to close it and it closes on you.', 2],
    ['TVHEAD', 'tech', 2, 'bal', ['static_skin', 'tech_ward'], 'biped', 'a thin figure in a suit with a crt for a head. the screen shows one eye. it is always your eye.', 2],
    ['CHRONOWL', 'magic', 2, 'speed', ['quickboot', 'magic_ward'], 'owl', 'an owl whose eyes are two clock faces running backwards. spend a night near it and wake up younger and terrified.', 2],
    ['MIRRORMIMIC', 'magic', 4, 'glass', ['adaptive', 'nullfield'], 'mirror', 'an ornate mirror. the reflection inside is a monster reaching out. it moves a moment before you do.', 2],
    ['ANTENNANT', 'power', 1, 'bruiser', ['static_skin', 'swarm'], 'ant', 'a soldier ant with radio-mast antennae. it calls in the colony with one pulse. there is always a colony.', 2],
    ['STARVORE', 'power', 4, 'striker', ['glass_cannon', 'intimidate'], 'black hole', 'a little black hole with a ring of teeth around its event horizon. light goes in. nothing comes out. not even screams.', 2]
  ];
  var SINGLE_LEVELS = [1, 5, 10, 16, 22, 30, 38, 46];
  SINGLE.forEach(function (t, k) {
    var id = 124 + k, total = t[2] <= 2 ? 280 + 15 * (t[2] - 1) : t[2] === 3 ? 390 : 445;
    put({
      id: id, name: t[0], tribe: t[7], line: 16 + (k % 7), lineId: lineSeq++, stage: 0, stages: 1, baseForm: id, cls: t[1], rarity: t[2],
      base: statsFor(total, P[t[3]]), learn: buildLearn(200 + k, t[7], t[1], SINGLE_LEVELS),
      abilities: [D.ABIL[t[4][0]], D.ABIL[t[4][1]]], blurb: t[6], plan: t[5]
    });
  });

  // ---- 145: NULLKING, the mythic single (only from a glitch event) ----
  put({
    id: 145, name: 'NULLKING', tribe: 2, line: 23, lineId: lineSeq++, stage: 0, stages: 1, baseForm: 145, cls: 'power', rarity: 5,
    mythic: true, scan: false,
    base: statsFor(500, P.bal),
    learn: buildLearn(299, 2, 'power', SINGLE_LEVELS).slice(0, 7).concat([[40, D.MOVE.blue_screen]]),
    abilities: [D.ABIL.kernel_panic, D.ABIL.adaptive], plan: 'floating biped',
    blurb: 'the final boss of the code world. a crowned king in a cape of static, its face a barcode no scanner can read. it only answers to glitches.'
  });

  // ---- 146-149: secret MEGA forms (Lv45+, high mood, MEGA SHARD; +25% stats over the base form; permanent) ----
  var MEGAS = [
    [146, 2, 'MEGA IRONMAW', 'iron_jaws', 'bear_trap', 'ironmaw in black-chrome war armour. a chainsaw jaw, a red-hot visor and exhaust stacks breathing fire. the padlock is gone. so is the leash.'],
    [147, 53, 'MEGA FRANKENKONG', 'lightning_surgery', 'reanimate', 'tesla coils arc across its shoulders and green serum burns in its veins. struck down, it simply gets back up.'],
    [148, 68, 'MEGA CATASTROFE', 'nub_tail_fury', 'nine_lives', 'a regal tuxedo cat, white chest, white paws, the little nub tail, crowned in glitch pixels. two ghost copies flicker behind it. the calm, unbeatable boss of every alley.'],
    [149, 99, 'MEGA SCRAPWIRE', 'root_kill', 'root_access', 'scrapwire found root. longer horns of bone and chrome, a wire halo, both eyes blazing and a third one opening. goat_os bends around it.']
  ];
  MEGAS.forEach(function (t) {
    var from = D.SPECIES[t[1]], base = {};
    D.STATS.forEach(function (st) { base[st] = Math.round(from.base[st] * D.MEGA_MULT); });
    from.mega = t[0];
    put({
      id: t[0], name: t[2], tribe: from.tribe, line: from.line, lineId: from.lineId, stage: from.stage, stages: from.stages,
      baseForm: from.baseForm, prev: from.id, cls: from.cls, rarity: 5, isMega: true, megaOf: from.id, secret: from.secret, scan: false,
      base: base, learn: from.learn.concat([[D.MEGA_LEVEL, D.MOVE[t[3]]]]), signature: D.MOVE[t[3]],
      abilities: [D.ABIL[t[4]], from.abilities[1]], blurb: t[5], plan: from.plan
    });
  });

  // ---- lookups (use these; never id arithmetic) ----
  D.lineBase = function (spId) { return D.SPECIES[spId].baseForm; };
  // all ids in the line, base form first, evolutions in order, then the mega (if any)
  D.lineOf = function (spId) {
    var s = D.SPECIES[spId], out = [], cur = D.SPECIES[s.baseForm], megas = [];
    while (cur) { out.push(cur.id); if (cur.mega != null) megas.push(cur.mega); cur = cur.evolve ? D.SPECIES[cur.evolve.to] : null; }
    return out.concat(megas);
  };
  D.speciesByStage = function (stage) { return D.SPECIES.filter(function (s) { return s.stage === stage && s.scan; }); };
  // species that can appear from scans (wild) / hatch from eggs (base forms only)
  D.scanPool = function () { return D.SPECIES.filter(function (s) { return s.scan; }); };
  D.eggPool = function () { return D.SPECIES.filter(function (s) { return s.scan && s.prev == null; }); };
  // can this form exist at level L? (each earlier evolution's level must be reached)
  D.allowedAt = function (spId, L) {
    var s = D.SPECIES[spId];
    while (s.prev != null) { var p = D.SPECIES[s.prev]; if (s.isMega) { if (L < D.MEGA_LEVEL) return false; } else if (p.evolve && L < p.evolve.at) return false; s = p; }
    return true;
  };
  // the form a wild/trainer beast of this line would have at level L (walks back to younger forms)
  D.formAt = function (spId, L) {
    var s = D.SPECIES[spId];
    while (s.prev != null && !D.allowedAt(s.id, L)) s = D.SPECIES[s.prev];
    return s.id;
  };
  D.item = function (id) { return D.ITEMS[id] || null; };
})(typeof window !== 'undefined' ? window : globalThis);
