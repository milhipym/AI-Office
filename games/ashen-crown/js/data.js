'use strict';
/* 잿빛 왕관 — 정적 데이터: 직업, 몬스터, 성, 길드, 이야기 */

const TILE = 16, MAPW = 120, MAPH = 120;
const T = { GRASS:0, DIRT:1, ASH:2, SNOW:3, SWAMP:4, FLOOR:5, WALL:6, TREE:7, ROCK:8, WATER:9,
  THORN:10, DEADTREE:11, PINE:12, SCORCH:13, RUG:14, HOUSE:15, THORNFLOOR:16, DECOR:17 };
const SOLID = new Set([T.WALL, T.TREE, T.ROCK, T.WATER, T.THORN, T.DEADTREE, T.PINE, T.HOUSE, T.DECOR]);

const VILLAGE = { x: 24, y: 99, name: '까마귀 둥지' };

const CLASSES = {
  knight: {
    name: '서약기사', tag: '근접 · 방어',
    desc: '부러진 서약의 방패를 든 기사. 적 한가운데서 버티며 성문을 연다.',
    hp: 170, mp: 40, atk: 12, def: 8, spd: 62, range: 20, atkCd: 0.55, ranged: false,
    hpLv: 28, mpLv: 4, atkLv: 2.3, defLv: 1.5,
    look: { skin:'#d9b08c', hair:'#2a2420', armor:'#6a7486', trim:'#aeb7c8', legs:'#3a4050', cape:'#7a1f27', helm:'helm', weapon:'sword', shield:'#7a1f27' },
    skills: [
      { id:'bash',  name:'방패 강타', short:'강타',   lv:1, mp:8,  cd:5,  type:'arc',  mult:1.9, range:28, stun:1.6, desc:'정면의 적을 후려쳐 기절시킨다.' },
      { id:'whirl', name:'회전 베기', short:'회전',   lv:4, mp:14, cd:8,  type:'nova', mult:1.7, radius:40, color:'#d8dce6', desc:'주위의 모든 적을 벤다.' },
      { id:'oath',  name:'불굴의 서약', short:'서약', lv:8, mp:20, cd:22, type:'buff', dur:7, defMul:0.45, heal:0.25, desc:'7초간 받는 피해가 크게 줄고 체력을 회복한다.' }
    ]
  },
  arbalist: {
    name: '까마귀 사수', tag: '원거리 · 기동',
    desc: '깃발단의 석궁수. 멀리서 꿰뚫고, 잡히기 전에 사라진다.',
    hp: 138, mp: 55, atk: 14, def: 5, spd: 68, range: 96, atkCd: 0.7, ranged: true, projColor: '#d9c9a0', projSpeed: 230,
    hpLv: 22, mpLv: 6, atkLv: 2.7, defLv: 1.0,
    look: { skin:'#cfa582', hair:'#191919', armor:'#3d4a3a', trim:'#8a7a4a', legs:'#2c2a26', cape:'#20242c', helm:'hood', weapon:'xbow' },
    skills: [
      { id:'pierce', name:'관통 볼트', short:'관통',   lv:1, mp:9,  cd:4,  type:'shot',   mult:2.3, pierce:true, speed:300, color:'#f0e0a8', desc:'일직선의 적을 모두 꿰뚫는다.' },
      { id:'rain',   name:'화살비', short:'화살비',   lv:4, mp:16, cd:9,  type:'ground', mult:2.0, radius:36, delay:0.5, color:'#d9c9a0', desc:'지정한 곳에 화살을 쏟아붓는다.' },
      { id:'leap',   name:'그림자 도약', short:'도약', lv:8, mp:12, cd:10, type:'dash',   dist:64, spdMul:1.45, dur:4, desc:'순식간에 물러나고 잠시 빨라진다.' }
    ]
  },
  ashbinder: {
    name: '재의 주술사', tag: '마법 · 광역',
    desc: '잿빛 비를 읽는 자. 약하지만, 전장을 통째로 태운다.',
    hp: 124, mp: 90, atk: 16, def: 4, spd: 60, range: 88, atkCd: 0.8, ranged: true, projColor: '#b48cff', projSpeed: 190,
    hpLv: 20, mpLv: 10, atkLv: 3.0, defLv: 0.9,
    look: { skin:'#c9b5a8', hair:'#8d8d99', armor:'#3a2d4a', trim:'#8b6fc0', legs:'#2a2136', cape:null, helm:'hood', weapon:'staff', robe:true },
    skills: [
      { id:'storm', name:'재 폭풍', short:'폭풍',   lv:1, mp:14, cd:5,  type:'ground', mult:2.5, radius:38, delay:0.55, color:'#b48cff', desc:'재의 소용돌이를 일으켜 범위 피해.' },
      { id:'chain', name:'서리 사슬', short:'사슬', lv:4, mp:16, cd:10, type:'nova',   mult:1.1, radius:52, slow:3.5, color:'#9fd8ff', desc:'주위의 적을 얼려 느리게 만든다.' },
      { id:'drain', name:'영혼 흡수', short:'흡수', lv:8, mp:22, cd:12, type:'drain',  mult:2.8, range:100, heal:0.6, desc:'적의 생명을 빨아들여 회복한다.' }
    ]
  }
};

/* 몬스터: hp/atk 는 레벨 공식에 곱하는 배수 */
const MOBS = {
  wolf:      { name:'잿빛 늑대',   spr:'wolf',      hp:0.9, atk:1.0, spd:60, range:13, cd:1.1 },
  skel:      { name:'떠도는 해골', spr:'skel',      hp:1.1, atk:0.9, spd:38, range:15, cd:1.3 },
  deserter:  { name:'탈영병',      spr:'deserter',  hp:1.2, atk:1.0, spd:46, range:16, cd:1.2 },
  bowman:    { name:'탈영 궁수',   spr:'bowman',    hp:0.8, atk:0.9, spd:42, range:84, cd:1.7, ranged:true, proj:'#c9b98a' },
  ghoul:     { name:'늪 구울',     spr:'ghoul',     hp:1.4, atk:1.0, spd:40, range:15, cd:1.2 },
  cultist:   { name:'재의 광신도', spr:'cultist',   hp:0.8, atk:1.1, spd:40, range:84, cd:1.8, ranged:true, proj:'#9be36a' },
  frostwolf: { name:'서리 늑대',   spr:'frostwolf', hp:1.0, atk:1.1, spd:66, range:13, cd:1.0 },
  wraith:    { name:'서리 망령',   spr:'wraith',    hp:0.9, atk:1.2, spd:44, range:80, cd:1.8, ranged:true, proj:'#9fd8ff' },
  thornkn:   { name:'가시 기사',   spr:'thornkn',   hp:1.5, atk:1.1, spd:44, range:17, cd:1.2 },
  rosewitch: { name:'장미 마녀',   spr:'rosewitch', hp:0.9, atk:1.3, spd:42, range:86, cd:1.8, ranged:true, proj:'#ff6f91' },
  ashguard:  { name:'재의 근위병', spr:'ashguard',  hp:1.6, atk:1.2, spd:46, range:17, cd:1.1 },
  ashwraith: { name:'재 망령',     spr:'ashwraith', hp:1.0, atk:1.4, spd:46, range:84, cd:1.7, ranged:true, proj:'#ffb36a' }
};

/* 지역: 사냥터 구성과 권장 레벨 */
const ZONES = {
  home:  { name:'까마귀 들판',   lv:[1,3],   mobs:['wolf','wolf','skel'] },
  south: { name:'불탄 평원',     lv:[4,7],   mobs:['deserter','bowman','wolf'] },
  west:  { name:'검은 늪',       lv:[8,11],  mobs:['ghoul','cultist','ghoul'] },
  north: { name:'서리 고원',     lv:[12,15], mobs:['frostwolf','wraith','frostwolf'] },
  east:  { name:'가시 숲',       lv:[16,19], mobs:['thornkn','rosewitch','thornkn'] },
  ash:   { name:'재의 벌판',     lv:[20,22], mobs:['ashguard','ashwraith'] }
};

const CASTLES = [
  { id:'iron',  name:'철맹세 성',  cx:60,  cy:100, half:9,  gate:'N', lv:5,  tier:1,
    lord:{ name:'용병왕 브란', abil:['charge','nova'], col:'#ff8a4a',
      look:{ skin:'#b98a6a', hair:'#5a2a1a', armor:'#5a4a3a', trim:'#c08a3a', legs:'#3a2a20', cape:'#4a2a1a', helm:'horn', weapon:'axe' } } },
  { id:'tower', name:'흑탑 성채',  cx:19,  cy:60,  half:9,  gate:'E', lv:9,  tier:2,
    lord:{ name:'대주교 모르겐', abil:['bolts','summon'], col:'#9be36a', ranged:true,
      look:{ skin:'#b9b9a8', hair:'#e0e0e0', armor:'#2a2a2a', trim:'#c9b45a', legs:'#1a1a1a', cape:null, helm:'mitre', weapon:'staff', robe:true } } },
  { id:'frost', name:'서리문 성',  cx:60,  cy:19,  half:9,  gate:'S', lv:13, tier:3,
    lord:{ name:'서리백작 할드', abil:['frost','bolts'], col:'#9fd8ff',
      look:{ skin:'#a8c0d0', hair:'#e8f0f8', armor:'#5a7a9a', trim:'#d0e8f8', legs:'#3a4a6a', cape:'#d0e0f0', helm:'crown', weapon:'spear' } } },
  { id:'rose',  name:'가시장미 성', cx:100, cy:60,  half:9,  gate:'W', lv:17, tier:4,
    lord:{ name:'여백작 이졸데', abil:['meteor','summon'], col:'#ff6f91', ranged:true,
      look:{ skin:'#e8d0c8', hair:'#7a1028', armor:'#6a1028', trim:'#d0a0a8', legs:'#3a0818', cape:null, helm:'crown', weapon:'staff', robe:true } } },
  { id:'crown', name:'왕도 벨마르', cx:60,  cy:60,  half:12, gate:'S', lv:21, tier:5, royal:true,
    lord:{ name:'재의 왕 알드릭', abil:['meteor','bolts','summon','nova'], col:'#ffb36a',
      look:{ skin:'#8a8a8a', hair:'#3a3a3a', armor:'#3a3a40', trim:'#d9b45a', legs:'#2a2a2e', cape:'#5a1016', helm:'crown', weapon:'sword', ghost:true } } }
];
const GATE_DIR = { N:[0,-1], S:[0,1], E:[1,0], W:[-1,0] };

const PLAYER_GUILD = { id:'player', name:'까마귀 깃발단', color:'#d9b45a' };
const GUILDS = [
  { id:'wolves', name:'붉은 늑대단',     color:'#c0392b', leader:'피송곳니 가르' },
  { id:'lily',   name:'검은 백합 상회',   color:'#8e5bd0', leader:'상회주 베아트릭스' },
  { id:'mask',   name:'철가면 용병대',   color:'#3f9f98', leader:'이름 없는 대장' }
];

/* 가짜 월드 채팅(싱글 플레이에서 MMO 분위기를 내는 연출) */
const NICKS = ['달빛사냥꾼','성문부수는곰','철혈의제이','새벽두시','재를먹는자','은화한닢','북풍','녹슨단검','까치발','밤까마귀','서리꽃','무쇠턱'];
const CHATTER = [
  '철맹세 성 치실 분 구해요. 방패 한 분만.',
  '강화 +7에서 세 번 연속 실패… 대장장이 얼굴도 보기 싫다',
  '늪 구울한테 물리면 물약값이 더 나옴',
  '성 하나 먹으면 세금이 쏠쏠합니다. 대신 잠을 못 자요.',
  '수비대 강화 안 해두면 자리 비운 사이에 털립니다',
  '서리 고원은 13렙 전엔 가지 마세요. 진심으로.',
  '붉은 늑대단 또 움직인다는 소문',
  '오스윈 영감, 뭔가 숨기는 눈인데',
  '왕도 성문은 네 성을 다 가져야 열린대요',
  '화살비 범위 생각보다 넓네요',
  '용병은 성을 가질수록 더 데리고 다닐 수 있음',
  '잿빛 비가 그친 날을 본 사람 있나요?',
  '지도 열면 내 성으로 바로 귀환 됩니다',
  '가시장미 성 여백작 운석 패턴, 바닥 빨간 원 보고 피하세요'
];

/* ───────── 이야기 ───────── */
const STORY = {
  intro: [
    '벨마르의 왕 알드릭이 숨을 거둔 밤, 하늘에서 재가 비처럼 내렸다.',
    '왕관은 다섯 조각으로 갈라졌고, 조각을 쥔 다섯 성주는 죽지 않는 "재의 군주"가 되었다.',
    '그날 변경을 지키던 까마귀 깃발단은 이유도 모른 채 몰살당했다.',
    '그리고 십 년. 살아남은 단 한 사람이 폐허가 된 둥지로 돌아온다.',
    '— 깃발을 다시 세우려면, 성이 필요하다.'
  ],
  oswin0: [
    ['오스윈', '…살아 있었구나. 깃발단의 마지막 까마귀.'],
    ['오스윈', '나는 오스윈. 한때 네 단장의 종자였다. 지금은 이 폐허의 묘지기지.'],
    ['오스윈', '다섯 성주가 왕관 조각을 하나씩 쥐고 있다. 조각을 가진 한 그들은 죽지 않아. 성의 깃발을 꺾기 전에는.'],
    ['오스윈', '서두르지 마라. 먼저 들판의 잿빛 늑대 다섯 마리. 네 칼이 아직 쓸 만한지 보자.']
  ],
  oswin1: [
    ['오스윈', '쓸 만하군. 이건 깃발단 금고에 남아 있던 것이다. 받아라.'],
    ['오스윈', '북쪽 길을 따라가면 철맹세 성이다. 성주는 용병왕 브란. 다섯 중 가장 약하지만, 가장 먼저 배신한 자다.'],
    ['오스윈', '성문을 부수고, 성주를 베고, 깃발을 꺾어라. 그러면 그 성은 깃발단의 것이다.'],
    ['오스윈', '혼자는 무리다. 용병대장에게 사람을 사고, 대장간에서 무기를 벼려라. 5레벨은 되어야 문 앞에 설 수 있을 게다.']
  ],
  oswinIdle: [
    ['오스윈', '성을 가지면 다른 길드들이 냄새를 맡는다. 수비대를 키워 둬라.'],
    ['오스윈', '네 성을 모두 손에 넣으면 왕도의 봉인이 풀린다. 그때 다시 이야기하자.']
  ],
  oswinAll: [
    ['오스윈', '네 조각이 모였구나. 왕도의 문이 열렸다.'],
    ['오스윈', '…성주들이 내 얘기를 했겠지. 변명은 왕좌 앞에서 하마. 와라.']
  ],
  lordIntro: {
    iron:  [['용병왕 브란', '까마귀 문장? 하, 십 년 전에 다 죽인 줄 알았는데.'], ['용병왕 브란', '맹세는 값을 치른 쪽에 하는 거다, 꼬마. 덤벼.']],
    tower: [['대주교 모르겐', '재는 기도의 응답이니라. 너는 응답을 거스르려는 것이냐.']],
    frost: [['서리백작 할드', '그 깃발… 내가 직접 꺾었던 깃발이군. 다시 꺾어 주지.']],
    rose:  [['여백작 이졸데', '가엾어라. 누가 너를 여기까지 보냈는지도 모르고 왔구나.']],
    crown: [['오스윈', '폐하. 그릇을 데려왔습니다.'], ['재의 왕 알드릭', '…오스윈. 십 년이 걸렸구나.'], ['오스윈', '까마귀여, 용서는 바라지 않는다. 다만 왕관을 써라. 그래야 폐하께서 눈을 감으신다.'], ['재의 왕 알드릭', '아니. 짐은 감지 않는다. 그릇은 짐이 입겠다.']]
  },
  lordDeath: {
    iron:  [['용병왕 브란', '크흑… 하나 알려주지. 왕은 죽은 게 아니야.'], ['용병왕 브란', '우리 다섯이 왕관을 쪼갰다. 죽일 수가 없어서. 그게… 우리 반역의 전부다.']],
    tower: [['대주교 모르겐', '재의 비는… 왕의 기도였다. 죽지 않는 군대를 달라는.'], ['대주교 모르겐', '우리는 그 기도를 다섯으로 나눠 가졌을 뿐. 죄도 다섯으로.']],
    frost: [['서리백작 할드', '깃발단을 벤 건 나다. 왕명이었지. 왕의 비밀을 본 자들이었으니.'], ['서리백작 할드', '명을 들고 온 자는 왕의 마지막 시종… 오스윈이라 했다.']],
    rose:  [['여백작 이졸데', '조각을 다 모은 자는 다음 "그릇"이 돼. 왕이 갈아입을 새 몸.'], ['여백작 이졸데', '오스윈이 왜 하필 너를 살려 두었겠니. 까마귀는… 재에 가장 잘 타거든.']],
    crown: [['재의 왕 알드릭', '…비가, 그치는가.'], ['오스윈', '폐하…! …까마귀여. 왕관은 이제 네 것이다. 쓰든, 부수든.']]
  },
  shard: {
    iron:  '왕관 조각 〈맹세〉를 얻었다. 쥐고 있으면 누군가의 약속이 귓가에 들린다.',
    tower: '왕관 조각 〈기도〉를 얻었다. 차갑고, 끊임없이 무언가를 바라는 조각이다.',
    frost: '왕관 조각 〈침묵〉을 얻었다. 깃발단의 마지막 밤이 스쳐 지나간다.',
    rose:  '왕관 조각 〈그릇〉을 얻었다. 조각들이 서로를 향해 떨기 시작한다.'
  },
  endingWear: [
    '그대는 왕관을 썼다.',
    '다섯 성에 까마귀 깃발이 오르고, 벨마르는 십 년 만에 하나의 왕을 가졌다.',
    '재의 비는 그치지 않았다. 다만 이제 그 비는 그대의 기도를 듣는다.',
    '오스윈은 무릎을 꿇었다. 그의 눈에 비친 것이 그대인지, 옛 왕인지는 알 수 없었다.',
    '〈결말 — 잿빛 왕〉'
  ],
  endingBreak: [
    '그대는 왕관을 부쉈다.',
    '조각들이 재가 되어 흩어지자, 십 년 만에 구름이 걷혔다.',
    '죽지 못하던 자들이 비로소 쓰러졌고, 오스윈도 조용히 그 곁에 누웠다.',
    '왕 없는 땅. 성은 이제 깃발을 꽂는 자의 것이다. 길드들의 긴 전쟁이 시작된다.',
    '〈결말 — 새벽의 깃발〉'
  ]
};
