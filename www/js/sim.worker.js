const TOTAL = 1200;
let owners = new Int8Array(TOTAL);
let pop = new Float32Array(TOTAL);
let army = new Int32Array(TOTAL);
let eco = new Int32Array(TOTAL);
let neighbors = [];

// 0:Iran, 1:Europe, 2:China, 3:Egypt/Africa, 4:USA, 5:Russia, 6:India, 7:Brazil, 8:Neutral
let playerEmp = 0;
let scenario = 'modern';
let relations = {};
let year = 2026, month = 1, day = 1;
let playerGold = 30000;
let taxRate = 25;       // 10% تا 50%
let stability = 85;     // 0% تا 100%
let techPoints = 0;
let tech = { mil: 1, eco: 1, adm: 1 };

let empCounts = new Int32Array(9);
let empArmies = new Int32Array(9);
let empEcos = new Int32Array(9);
let empScores = new Int32Array(9);
let aiTick = 0;

function recountAll() {
  empCounts.fill(0); empArmies.fill(0); empEcos.fill(0); empScores.fill(0);
  for (let i = 0; i < TOTAL; i++) {
    const o = owners[i];
    empCounts[o]++;
    empArmies[o] += army[i];
    empEcos[o] += eco[i];
  }
  for (let e = 0; e < 8; e++) {
    empScores[e] = empCounts[e] * 50 + Math.floor(empArmies[e] / 1000) * 3 + empEcos[e];
  }
}

function resetRelations() {
  relations = {};
  for (let i = 0; i < 8; i++) if (i !== playerEmp) relations[i] = 'neutral';
}

self.onmessage = (e) => {
  const msg = e.data;

  if (msg.type === 'init') {
    const coords = msg.coords;
    neighbors = msg.neighbors;
    playerEmp = msg.playerEmp ?? 0;
    scenario = msg.scenario || 'modern';
    year = scenario === 'ancient' ? -500 : (scenario === 'shattered' ? 1444 : 2026);
    month = 1; day = 1; playerGold = 30000; taxRate = 25; stability = 85;
    techPoints = 100; tech = { mil: 1, eco: 1, adm: 1 }; aiTick = 0;
    resetRelations();

    const spread = scenario === 'shattered' ? 0.45 : 1.0;

    for (let i = 0; i < TOTAL; i++) {
      const lat = coords[i * 2], lon = coords[i * 2 + 1];
      let o = 8; // بی‌طرف

      if (lat > 20 && lat < 44 && lon > 40 && lon < 66) o = 0;           // ایران
      else if (lat > 35 && lat < 60 && lon > -10 && lon < 32) o = 1;     // اروپا / روم
      else if (lat > 18 && lat < 48 && lon > 95 && lon < 135) o = 2;     // چین / شرق
      else if (lat > -20 && lat < 32 && lon > -15 && lon < 38) o = 3;    // مصر / آفریقا
      else if (lat > 22 && lat < 54 && lon > -125 && lon < -65) o = 4;   // آمریکا / غرب
      else if (lat > 48 && lat < 75 && lon > 32 && lon < 140) o = 5;     // روسیه / شمال
      else if (lat > 6 && lat < 32 && lon > 66 && lon < 94) o = 6;       // هند
      else if (lat > -40 && lat < 10 && lon > -80 && lon < -35) o = 7;   // برزیل / جنوب

      if (scenario === 'shattered' && Math.random() > spread) o = 8;
      owners[i] = o;

      pop[i] = 60000 + Math.floor(Math.random() * 440000);
      eco[i] = 12 + Math.floor(Math.random() * 45);
      army[i] = o === 8 ? (2500 + Math.floor(Math.random() * 5000)) : (6000 + Math.floor(Math.random() * 14000));
    }
    recountAll();
    self.postMessage({
      type: 'ready', owners, eco, army, playerGold, taxRate, stability, techPoints, tech,
      empCounts: Array.from(empCounts), empArmies: Array.from(empArmies),
      empEcos: Array.from(empEcos), empScores: Array.from(empScores),
      relations, playerEmp, scenario, date: formatDate()
    });
  }

  else if (msg.type === 'tick') {
    day++;
    if (day > 30) { day = 1; month++; }
    if (month > 12) { month = 1; year++; if (year === 0) year = 1; }

    // اثر مالیات روی ثبات کشور
    if (taxRate > 30) stability = Math.max(15, stability - 0.15 * ((taxRate - 30) / 5));
    else if (taxRate < 25) stability = Math.min(100, stability + 0.15);

    const stabMult = 0.5 + (stability / 100) * 0.7;
    const taxMult = taxRate / 25;
    const ecoTechMult = 1 + (tech.eco - 1) * 0.18;

    let dailyIncome = 0;
    for (let i = 0; i < TOTAL; i++) {
      pop[i] += pop[i] * 0.0001;
      if (owners[i] === playerEmp) dailyIncome += eco[i];
    }
    dailyIncome = Math.floor(dailyIncome * taxMult * stabMult * ecoTechMult);
    playerGold += dailyIncome;
    techPoints += Math.floor((8 + empCounts[playerEmp] * 0.4) * (1 + (tech.adm - 1) * 0.2));

    let mapChanged = false, aiEvent = null, battles = [];
    aiTick++;
    if (aiTick >= 5) {
      aiTick = 0;
      for (let emp = 0; emp < 8; emp++) {
        if (emp === playerEmp || empCounts[emp] === 0) continue;
        const borderTargets = [];
        for (let i = 0; i < TOTAL; i++) {
          if (owners[i] === emp && neighbors[i]) {
            for (let n of neighbors[i]) {
              const targetOwn = owners[n];
              if (targetOwn === emp) continue;
              if (targetOwn === playerEmp && relations[emp] !== 'war') continue;
              borderTargets.push(n);
            }
          }
        }
        if (borderTargets.length > 0) {
          const neutrals = borderTargets.filter(id => owners[id] === 8);
          const warTargets = borderTargets.filter(id => owners[id] === playerEmp && relations[emp] === 'war');
          const pool = warTargets.length > 0 ? warTargets : (neutrals.length > 0 ? neutrals : borderTargets);
          const target = pool[Math.floor(Math.random() * pool.length)];
          const prevOwner = owners[target];

          battles.push(target);
          const defPower = prevOwner === playerEmp ? army[target] * (1 + (tech.mil - 1) * 0.2) : army[target];
          if (prevOwner === playerEmp && defPower > 19000) {
            army[target] = Math.max(2000, army[target] - 4000);
          } else {
            owners[target] = emp;
            army[target] = 7500;
            mapChanged = true;
            if (prevOwner === playerEmp) aiEvent = { emp, prov: target + 1 };
          }
        }
      }
      if (mapChanged) recountAll();
    }

    self.postMessage({
      type: 'tickDone', date: formatDate(),
      playerGold, dailyIncome, stability: Math.round(stability), techPoints,
      empCounts: Array.from(empCounts), empArmies: Array.from(empArmies),
      empEcos: Array.from(empEcos), empScores: Array.from(empScores),
      owners: mapChanged ? owners : null, army: mapChanged ? army : null,
      aiEvent, battles
    });
  }

  else if (msg.type === 'setTax') {
    taxRate = Math.max(10, Math.min(50, msg.val));
    self.postMessage({ type: 'budgetUpdated', taxRate, stability: Math.round(stability) });
  }

  else if (msg.type === 'buyTech') {
    const key = msg.key;
    const cost = tech[key] * 250;
    if (techPoints >= cost) {
      techPoints -= cost;
      tech[key]++;
      self.postMessage({ type: 'techUpdated', tech, techPoints, key });
    } else {
      self.postMessage({ type: 'noTech', need: cost });
    }
  }

  else if (msg.type === 'setRelation') {
    const { emp, rel } = msg;
    if (rel === 'ally' && playerGold < 5000) { self.postMessage({ type: 'noGold', need: 5000 }); return; }
    if (rel === 'peace' && playerGold < 3000) { self.postMessage({ type: 'noGold', need: 3000 }); return; }
    if (rel === 'ally') playerGold -= 5000;
    if (rel === 'peace') playerGold -= 3000;
    relations[emp] = rel === 'peace' ? 'neutral' : rel;
    self.postMessage({ type: 'diploUpdated', relations, playerGold, emp, rel: relations[emp] });
  }

  else if (msg.type === 'getProv') {
    const id = msg.id;
    self.postMessage({ type: 'provInfo', id, owner: owners[id], pop: Math.floor(pop[id]), army: army[id], eco: eco[id], relations });
  }

  else if (msg.type === 'recruit') {
    const id = msg.id;
    if (owners[id] === playerEmp && playerGold >= 1500) {
      playerGold -= 1500; army[id] += Math.floor(15000 * (1 + (tech.mil - 1) * 0.15)); recountAll();
      self.postMessage({ type: 'provInfo', id, owner: playerEmp, pop: Math.floor(pop[id]), army: army[id], eco: eco[id], playerGold, relations, empArmies: Array.from(empArmies), empScores: Array.from(empScores), armyArr: army });
    } else self.postMessage({ type: 'noGold', need: 1500 });
  }

  else if (msg.type === 'upgrade') {
    const id = msg.id;
    if (owners[id] === playerEmp && playerGold >= 2000) {
      playerGold -= 2000; eco[id] += 25; recountAll();
      self.postMessage({ type: 'provInfo', id, owner: playerEmp, pop: Math.floor(pop[id]), army: army[id], eco: eco[id], playerGold, relations, empEcos: Array.from(empEcos), empScores: Array.from(empScores), ecoArr: eco });
    } else self.postMessage({ type: 'noGold', need: 2000 });
  }

  else if (msg.type === 'conquer') {
    const id = msg.id;
    const targetOwn = owners[id];
    if (targetOwn < 8 && targetOwn !== playerEmp && relations[targetOwn] !== 'war') {
      self.postMessage({ type: 'needWar', emp: targetOwn }); return;
    }
    const milDiscount = Math.max(0.5, 1 - (tech.mil - 1) * 0.1);
    const cost = Math.max(800, Math.floor(army[id] * 0.35 * milDiscount));
    if (targetOwn !== playerEmp && playerGold >= cost) {
      playerGold -= cost; owners[id] = playerEmp; army[id] = 10000;
      recountAll();
      self.postMessage({
        type: 'conquered', id, owner: playerEmp, pop: Math.floor(pop[id]), army: army[id], eco: eco[id],
        playerGold, empCounts: Array.from(empCounts), empArmies: Array.from(empArmies),
        empEcos: Array.from(empEcos), empScores: Array.from(empScores), relations, armyArr: army
      });
    } else self.postMessage({ type: 'noGold', need: cost });
  }

  else if (msg.type === 'exportSave') {
    self.postMessage({
      type: 'saveData',
      data: { year, month, day, playerGold, playerEmp, scenario, taxRate, stability, techPoints, tech, relations, owners: Array.from(owners), pop: Array.from(pop), army: Array.from(army), eco: Array.from(eco) }
    });
  }

  else if (msg.type === 'loadSave') {
    const s = msg.data;
    year = s.year; month = s.month; day = s.day; playerGold = s.playerGold;
    playerEmp = s.playerEmp ?? 0; scenario = s.scenario || 'modern';
    taxRate = s.taxRate ?? 25; stability = s.stability ?? 85;
    techPoints = s.techPoints ?? 0; tech = s.tech || { mil: 1, eco: 1, adm: 1 };
    relations = s.relations || {};
    owners = new Int8Array(s.owners); pop = new Float32Array(s.pop);
    army = new Int32Array(s.army); eco = new Int32Array(s.eco);
    recountAll();
    self.postMessage({
      type: 'loaded', date: formatDate(), owners, eco, army, playerGold, taxRate, stability: Math.round(stability),
      techPoints, tech, empCounts: Array.from(empCounts), empArmies: Array.from(empArmies),
      empEcos: Array.from(empEcos), empScores: Array.from(empScores), relations, playerEmp, scenario
    });
  }
};

function formatDate() {
  const yStr = year < 0 ? `${Math.abs(year)} BC` : `${year}`;
  return `${yStr} / ${String(month).padStart(2, '0')} / ${String(day).padStart(2, '0')}`;
}
