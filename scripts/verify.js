#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PACK = path.join(ROOT, 'scripts', 'pack.ps1');
const IMPORT_CSV = path.join(ROOT, 'scripts', 'import_csv.ps1');
const NW_RUN = path.join(ROOT, 'scripts', 'nw_run.ps1');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('  [FAIL]', msg);
  } else {
    passed++;
  }
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'work') continue;
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function loadCalc(calcPath) {
  const code = fs.readFileSync(calcPath, 'utf8');
  const ctx = {};
  vm.runInNewContext(
    code + '\nfunction def(i){var p={},k;for(k in D)p[k]=D[k];for(k in CASES[i].p)p[k]=CASES[i].p[k];return p}',
    ctx,
    { filename: calcPath }
  );
  return ctx;
}

function checkNoBadStrings(name, ci, label, o, w) {
  const validV = ['ok', 'edge', 'na', 'fail'];
  assert(validV.includes(o.v), `${name} case ${ci} (${label}): invalid verdict '${o.v}'`);
  assert(typeof o.ck !== 'undefined' && Array.isArray(o.ck) && o.ck.length > 0, `${name} case ${ci} (${label}): empty ck`);
  assert(Array.isArray(w) && w.length === 2 && typeof w[0] === 'string' && w[0].trim().length > 0, `${name} case ${ci} (${label}): empty why()[0]`);
  const texts = [w[0], w[1], ...o.ck.flatMap(r => [String(r[0]), String(r[1]), String(r[2])])];
  for (const tx of texts) {
    assert(!/\bNaN\b/.test(tx), `${name} case ${ci} (${label}): NaN found in "${tx}"`);
    assert(!/\bundefined\b/.test(tx), `${name} case ${ci} (${label}): undefined found in "${tx}"`);
  }
  if (o.v !== 'ok') {
    assert(!/压力关系成立/.test(w[0]), `${name} case ${ci} (${label}): verdict '${o.v}' conflicts with why()[0] "${w[0]}"`);
  }
}

function testPack2D(assetName, tmpBase) {
  const src = path.join(ROOT, 'assets', assetName);
  const dst = path.join(tmpBase, assetName);
  copyDir(src, dst);
  const jobPath = path.join(dst, 'job.json');
  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  const out = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PACK, '-Job', jobPath, '-Only2D'],
    { encoding: 'utf8' }
  );
  const outFile = path.resolve(dst, job.page2d.out);
  assert(fs.existsSync(outFile), `${assetName}: pack.ps1 -Only2D did not create ${outFile}`);
  const html = fs.readFileSync(outFile, 'utf8');
  assert(!/__[A-Z0-9_]+__/.test(html), `${assetName}: unresolved placeholder in 2D HTML`);
  assert(!/<script[^>]+src=|<link[^>]+href=/i.test(html), `${assetName}: external resource found in 2D HTML`);
  assert(html.includes('不替代正式签字计算书') && /L[123] /.test(html), `${assetName}: missing geometry level / disclaimer banner in 2D HTML`);
  for (const m of html.matchAll(/<script(?![^>]*type=['"]text\/plain['"])[^>]*>([\s\S]*?)<\/script>/gi)) {
    new vm.Script(m[1], { filename: `${assetName}/2d.html` });
  }
  console.log(`  [PACK 2D OK] ${assetName} -> ${out.trim()}`);
  return { dst, jobPath, job, outFile };
}

function testPack3DCsv(assetName, tmpBase) {
  const dst = path.join(tmpBase, assetName);
  const jobPath = path.join(dst, 'job.json');
  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  if (!job.page3d || !fs.existsSync(IMPORT_CSV)) return;
  const csvLines = path.join(dst, job.csv_lines || 'lines.csv');
  if (!fs.existsSync(csvLines)) return;

  const impOut = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', IMPORT_CSV, '-Job', jobPath],
    { encoding: 'utf8' }
  );
  const packOut = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PACK, '-Job', jobPath, '-Only3D'],
    { encoding: 'utf8' }
  );
  const outFile = path.resolve(dst, job.page3d.out);
  assert(fs.existsSync(outFile), `${assetName}: pack.ps1 -Only3D did not create ${outFile}`);
  const html = fs.readFileSync(outFile, 'utf8');
  assert(!/__[A-Z0-9_]+__/.test(html), `${assetName}: unresolved placeholder in 3D HTML`);
  assert(!/<script[^>]+src=|<link[^>]+href=/i.test(html), `${assetName}: external resource found in 3D HTML`);
  for (const m of html.matchAll(/<script(?![^>]*type=['"]text\/plain['"])[^>]*>([\s\S]*?)<\/script>/gi)) {
    new vm.Script(m[1], { filename: `${assetName}/3d.html` });
  }
  assert(!/NaN"/.test(html), `${assetName}: found NaN" in 3D HTML`);
  const ltMatch = html.match(/LT=(\[\[[\s\S]*?\]\]),GEO_MODE=/);
  assert(!!ltMatch, `${assetName}: could not extract LT array from 3D HTML`);
  const ltArr = ltMatch ? JSON.parse(ltMatch[1]) : [];
  const szMap = Object.fromEntries(ltArr.map(r => [r[0], r[3]]));
  assert(szMap['P-101'] === 'DN150' && szMap['P-102'] === 'DN100' && szMap['P-103'] === 'DN50', `${assetName}: metric DN sizes mismatch in LT: ${JSON.stringify(szMap)}`);
  assert(Object.values(szMap).every(s => !/^50"?$/.test(s) && !/NaN/.test(s)), `${assetName}: invalid size value in LT: ${JSON.stringify(szMap)}`);
  assert(html.includes("GEO_MODE='iso'"), `${assetName}: GEO_MODE='iso' missing in 3D HTML`);
  assert(html.includes('L2 坐标/ISO布置') && html.includes('不替代正式签字计算书'), `${assetName}: missing geometry level/disclaimer banner in 3D HTML`);
  assert(html.includes('!FATL.has(l)') && !html.includes('L[l].fn!=MAIN'), `${assetName}: active main pipe wall visibility regression`);
  assert(html.includes('Math.max(ZMIN,Math.min(ZMAX,cam.t[2]))'), `${assetName}: pan() still uses hardcoded Z clamp`);

  // Verify every tube segment generated by import_csv.ps1 is a 2-point straight segment (6 numbers)
  const tubes = JSON.parse(fs.readFileSync(path.join(dst, 'work', 'out3d', 'tubes.json'), 'utf8'));
  assert(tubes.length > 0, `${assetName}: tubes.json empty`);
  tubes.forEach((seg, idx) => {
    assert(Array.isArray(seg[2]) && seg[2].length === 6, `${assetName}: tube[${idx}] is not a 2-point segment (len=${seg[2] && seg[2].length})`);
  });
  // Verify high-elevation Z = 18 m is present
  assert(tubes.some(seg => seg[2][2] >= 18 || seg[2][5] >= 18), `${assetName}: high-elevation EL +18 m segment missing`);

  console.log(`  [PACK 3D CSV OK] ${assetName} -> ${packOut.trim()} (${impOut.trim().split(/\r?\n/).pop()})`);
}

function testCalcSuite(assetName, opts) {
  const calcPath = path.join(ROOT, 'assets', assetName, 'scene', 'calc.js');
  const ctx = loadCalc(calcPath);
  assert(ctx.VT && ctx.VT.na, `${assetName}: VT.na missing`);

  ctx.CASES.forEach((c, ci) => {
    const p = ctx.def(ci);
    const o = ctx.calc(ci, p, 1);
    const w = ctx.why(ci, p, o, 1);
    checkNoBadStrings(assetName, ci, 'default', o, w);
    if (opts && opts.expectedVerdicts) {
      assert(
        o.v === opts.expectedVerdicts[ci],
        `${assetName} case ${ci} (${c.n}): expected '${opts.expectedVerdicts[ci]}', got '${o.v}'`
      );
    }

    (c.c || []).forEach(k => {
      const q = ctx.PAR[k];
      assert(!!q, `${assetName} case ${ci}: missing PAR['${k}']`);
      for (const val of [q[2], (q[2] + q[3]) / 2, q[3]]) {
        const ps = Object.assign({}, p, { [k]: val });
        const os = ctx.calc(ci, ps, 1);
        const ws = ctx.why(ci, ps, os, 1);
        checkNoBadStrings(assetName, ci, `slider ${k}=${val}`, os, ws);
      }
    });

    const badValues = [
      ['deleted', Symbol('del')],
      ['undefined', undefined],
      ['null', null],
      ['empty', ''],
      ['NaN', NaN],
      ['unconfirmed', { value: 100, status: 'unconfirmed' }],
      ['conflict', { value: 100, status: 'conflict' }],
      ['missingStatus', { value: 100 }],
      ['typoStatus', { value: 100, status: 'confirmd' }]
    ];
    const keysToTest = (opts && opts.caseRequiredKeys && opts.caseRequiredKeys(c, ci)) || c.c || Object.keys(ctx.PAR);
    keysToTest.forEach(k => {
      badValues.forEach(([tag, bv]) => {
        const pb = Object.assign({}, p);
        if (typeof bv === 'symbol') delete pb[k];
        else pb[k] = bv;
        const ob = ctx.calc(ci, pb, 1);
        const wb = ctx.why(ci, pb, ob, 1);
        checkNoBadStrings(assetName, ci, `bad ${k}=${tag}`, ob, wb);
        assert(
          ob.v !== 'ok',
          `${assetName} case ${ci} (${c.n}): setting critical param '${k}' to ${tag} yielded 'ok'!`
        );
        if (ob.v === 'na') {
          assert(Array.isArray(ob.miss) && ob.miss.length > 0, `${assetName} case ${ci}: verdict 'na' but o.miss is empty`);
        }
      });
    });
  });

  if (opts && opts.custom) opts.custom(ctx);

  // Whitelist check: stripping PAR[k][5] metadata on case 0 required key must yield na (never ok)
  const k0 = (opts && opts.caseRequiredKeys && opts.caseRequiredKeys(ctx.CASES[0], 0)[0]) || ctx.CASES[0].c[0];
  const savedMeta = ctx.PAR[k0][5];
  ctx.PAR[k0][5] = undefined;
  const oNoMeta = ctx.calc(0, ctx.def(0), 1);
  ctx.PAR[k0][5] = savedMeta;
  assert(oNoMeta.v === 'na', `${assetName}: missing PAR['${k0}'][5] metadata yielded '${oNoMeta.v}' instead of 'na'`);
}

function testStarterScene() {
  const calcCode = fs.readFileSync(path.join(ROOT, 'assets', 'starter', 'scene', 'calc.js'), 'utf8');
  const sceneCode = fs.readFileSync(path.join(ROOT, 'assets', 'starter', 'scene', 'scene.js'), 'utf8');
  const ctx = {
    RT: {
      main1: [[0, 0, 0], [10, 0, 0]],
      recycle1: [[0, 2, 0], [10, 2, 0]],
      relief1: [[5, 0, 0], [5, 0, 5]],
      relA: [[6, 0, 0], [6, 0, 5]],
      reliefA: [[7, 0, 0], [7, 0, 5]],
      relPSV: [[8, 0, 0], [8, 0, 5]]
    },
    len: () => 10,
    t: 5,
    mode: -1,
    cur: 0,
    par: {},
    O: null
  };
  vm.runInNewContext(calcCode + '\n' + sceneCode, ctx);
  ctx.par = { dp: 150, head: 120, set: 140 };
  ctx.O = ctx.calc(0, ctx.par, 1);
  let st = ctx.S0();
  assert(st.f.some(x => x.k === 'main1') && st.f.some(x => x.k === 'recycle1'), 'starter scene.js: ok should flow on main1+recycle1');
  assert(!st.f.some(x => ['relief1', 'relA', 'reliefA', 'relPSV'].includes(x.k)), 'starter scene.js: ok must not flow on relief routes');

  ctx.par = { dp: 150, head: undefined, set: 140 };
  ctx.O = ctx.calc(0, ctx.par, 1);
  st = ctx.S0();
  assert(st.f.length === 0, 'starter scene.js: na must stop all flow');

  ctx.par = { dp: 150, head: 160, set: 165 };
  ctx.O = ctx.calc(2, ctx.par, 1);
  st = ctx.S0();
  assert(st.f.length === 0 && st.red.length > 0, 'starter scene.js: fail(overDp) must stop forward flow and highlight red');

  ctx.par = { dp: 150, head: 160, set: 140 };
  ctx.O = ctx.calc(1, ctx.par, 1);
  st = ctx.S0();
  assert(['relief1', 'relA', 'reliefA', 'relPSV'].every(k => st.f.some(x => x.k === k)) && !st.f.some(x => x.k === 'main1'), 'starter scene.js: relief lift should flow on all relief routes only');
}

function testExampleSceneAnd2DNa(tmpBase) {
  // 1. example/scene/scene.js under na must stop flow, empty detail(), and match why()[0]
  const calcCode = fs.readFileSync(path.join(ROOT, 'assets', 'example', 'scene', 'calc.js'), 'utf8');
  const sceneCode = fs.readFileSync(path.join(ROOT, 'assets', 'example', 'scene', 'scene.js'), 'utf8');
  const ctx = {
    RT: { fillA: [[0,0,0],[10,0,0]], fillB: [[0,0,0],[10,2,0]], dose1: [[0,0,0],[5,0,0]], dose2: [[0,0,0],[5,1,0]], recA: [[0,0,0],[8,0,0]] },
    CU: { fillA: [0,10], fillB: [0,10], dose1: [0,5], dose2: [0,5], recA: [0,8] },
    len: () => 10, at: () => [0,0,0], near: () => 2,
    t: 8, mode: -1, cur: 0, par: {}, O: null, ACT: new Set(['CH-102']), L: { 'CH-102': { fn: 'dose', nps: 1 } }, onR: {}
  };
  vm.runInNewContext(calcCode + '\nfunction def(i){var p={},k;for(k in D)p[k]=D[k];for(k in CASES[i].p)p[k]=CASES[i].p[k];return p}\n' + sceneCode, ctx);
  for (const [ci, dropKey] of [[0, 'pfw'], [10, 'vg'], [8, 'T'], [5, 'q']]) {
    ctx.cur = ci;
    ctx.par = ctx.def(ci);
    delete ctx.par[dropKey];
    ctx.O = ctx.calc(ci, ctx.par, 1);
    ctx.onCalc();
    const st = ctx.S0();
    const ph = ctx.phase();
    const tg = ctx.tags(st);
    const dt = ctx.detail('CH-102');
    assert(ctx.O.v === 'na', `example scene.js case ${ci} drop ${dropKey}: expected na, got ${ctx.O.v}`);
    assert(st.f.length === 0, `example scene.js case ${ci} drop ${dropKey}: na must stop all 3D flow`);
    assert(tg.length === 0, `example scene.js case ${ci} drop ${dropKey}: na must not emit contradictory 3D tags`);
    assert(dt.length === 0, `example scene.js case ${ci} drop ${dropKey}: detail() under na must be empty`);
    assert(ph === ctx.why(ci, ctx.par, ctx.O, 1)[0], `example scene.js case ${ci} drop ${dropKey}: phase() disagrees with why()[0]: ${ph}`);
  }
  // Case 6 missing q: overall fail (pfw=65 > set=60) + startUnknown=true -> phase() must not claim '条件不满足'
  ctx.cur = 6; ctx.par = ctx.def(6); delete ctx.par.q; ctx.O = ctx.calc(6, ctx.par, 1);
  const ph6 = ctx.phase();
  assert(ctx.O.v === 'fail' && ctx.O.startUnknown && !/条件不满足/.test(ph6), `example scene.js fail+startUnknown bad phase: ${ph6}`);

  // 2. example/scene/page2d.html DOM/SVG mock: verify zero NaN attributes, zero chart curves under na, fail+startUnknown, and trial _ovr -> edge
  const tpl = fs.readFileSync(path.join(ROOT, 'assets', 'example', 'scene', 'page2d.html'), 'utf8').replace('__CALC__', calcCode);
  const scriptMatch = tpl.match(/<script>([\s\S]*?)<\/script>/);
  assert(!!scriptMatch, 'example page2d.html: missing script block');
  const badAttrs = [];
  function mkEl(tag) {
    const el = {
      tagName: tag, attrs: {}, children: [], _tx: '', value: '', className: '', id: '', style: {},
      get textContent() { return this._tx; },
      set textContent(v) { this._tx = String(v); if (v === '') this.children = []; },
      setAttribute(k, v) {
        const sv = String(v);
        if (sv === 'NaN' || /\bNaN\b/.test(sv)) badAttrs.push(`${tag}.${k}=${sv}`);
        this.attrs[k] = sv;
      },
      appendChild(c) { this.children.push(c); return c; },
      get firstChild() { return this.children[0]; },
      getTotalLength() { return 100; },
      getPointAtLength() { return { x: 10, y: 20 }; }
    };
    return el;
  }
  const byId = {};
  const doc = {
    getElementById(id) { return byId[id] || (byId[id] = mkEl('div')); },
    createElement(tag) { return mkEl(tag); },
    createElementNS(ns, tag) { return mkEl(tag); }
  };
  const win = {
    document: doc,
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => {}
  };
  win.window = win;
  vm.runInNewContext(scriptMatch[1], win, { filename: 'example/page2d.html' });
  for (const [ci, dropKey] of [[10, 'vg'], [5, 'q'], [0, 'pfw'], [8, 'T'], [9, 'q']]) {
    win.SIM.go(ci);
    win.SIM.setPar(dropKey, undefined);
    win.SIM.seek(8);
    assert(win.SIM.state().O.v === 'na', `example page2d case ${ci} drop ${dropKey}: expected na`);
    const chPaths = doc.getElementById('chart').children.filter(c => c.tagName === 'path');
    assert(chPaths.length === 0, `example page2d case ${ci} drop ${dropKey}: chart() drew ${chPaths.length} curve path(s) under na`);
  }
  assert(badAttrs.length === 0, `example page2d.html wrote NaN to SVG/DOM: ${badAttrs.join(', ')}`);
  // fail + startUnknown in 2D page
  win.SIM.go(6); win.SIM.setPar('q', undefined); win.SIM.seek(8);
  assert(!/条件不满足/.test(doc.getElementById('cap').textContent), `example page2d fail+startUnknown bad cap: ${doc.getElementById('cap').textContent}`);
  // Slider override on unconfirmed PAR.q yields 'edge' (trial warning, never confirmed 'ok')
  win.SIM.go(0);
  win.SIM.PAR.q[5].status = 'unconfirmed';
  win.SIM.go(0);
  assert(win.SIM.state().O.v === 'na', 'example page2d: unconfirmed PAR.q should yield na before slider drag');
  const qInp = doc.getElementById('ctls').children.find(l => l.children[2] && l.children[2].id === 'in_q').children[2];
  qInp.value = '1000';
  qInp.oninput();
  assert(win.SIM.state().O.v === 'edge' && win.SIM.state().O.trial.length > 0, `example page2d: slider override on unconfirmed param should yield trial 'edge', got '${win.SIM.state().O.v}'`);

  // 3. iso_check.ps1 no-ISO size preservation: reducer DN50 before Pipe DN100 -> picks DN100; fractional '1 1/2"' keeps space
  const dnDir = path.join(tmpBase, 'iso-dn-noiso');
  fs.mkdirSync(path.join(dnDir, 'work', 'geo', 'lines'), { recursive: true });
  fs.writeFileSync(path.join(dnDir, 'job.json'), JSON.stringify({ work: 'work', origin: [0, 0, 0], line_regex: '^W-' }), 'utf8');
  function mkBinRec(name, pts) {
    const nb = Buffer.from(name, 'utf8');
    const fl = new Float32Array(pts);
    const b = Buffer.concat([Buffer.from([nb.length]), nb, Buffer.alloc(4), Buffer.from(fl.buffer)]);
    b.writeInt32LE(fl.length, 1 + nb.length);
    return b;
  }
  fs.writeFileSync(
    path.join(dnDir, 'work', 'geo', 'lines', 'W-101.bin'),
    Buffer.concat([
      mkBinRec('DN50-W-101|Concentric Reducer-1', [0, 0, 0, 0.2, 0.03, 0, 0.2, -0.03, 0]),
      mkBinRec('DN 100-W-101|Pipe-1', [0.2, 0, 0, 9.2, 0.05, 0, 9.2, -0.05, 0])
    ])
  );
  fs.writeFileSync(
    path.join(dnDir, 'work', 'geo', 'lines', 'W-102.bin'),
    mkBinRec('1 1/2"-W-102|Pipe-1', [0, 0, 0, 4, 0.02, 0, 4, -0.02, 0])
  );
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'iso_check.ps1'), '-Job', path.join(dnDir, 'job.json')], { encoding: 'utf8' });
  const ltLines = fs.readFileSync(path.join(dnDir, 'work', 'linetab.txt'), 'utf8').trim().split(/\r?\n/);
  const byLn = Object.fromEntries(ltLines.map(r => { const c = r.split('\t'); return [c[0], c]; }));
  assert(byLn['W-101'][3] === 'DN100' && byLn['W-101'][7] === '9', `iso_check.ps1 should pick dominant Pipe DN100 over Reducer DN50 (got: ${JSON.stringify(byLn['W-101'])})`);
  assert(byLn['W-102'][3] === '1 1/2"', `iso_check.ps1 should preserve space in 1 1/2" (got: ${JSON.stringify(byLn['W-102'])})`);

  // 4. example-pump/scene/page2d.html DOM/SVG mock: na stops H-Q curve, neutralizes pipe stroke, hides 0.0 m3/h
  const pCalc = fs.readFileSync(path.join(ROOT, 'assets', 'example-pump', 'scene', 'calc.js'), 'utf8');
  const pTpl = fs.readFileSync(path.join(ROOT, 'assets', 'example-pump', 'scene', 'page2d.html'), 'utf8').replace('__CALC__', pCalc);
  const pScript = pTpl.match(/<script>([\s\S]*?)<\/script>/);
  assert(!!pScript, 'example-pump page2d.html: missing script block');
  const pBadAttrs = [];
  const pById = {};
  function mkEl2(tag) {
    return {
      tagName: tag, attrs: {}, children: [], _tx: '', value: '', className: '', id: '', style: {},
      get textContent() { return this._tx; },
      set textContent(v) { this._tx = String(v); if (v === '') this.children = []; },
      setAttribute(k, v) { const sv = String(v); if (sv === 'NaN' || /\bNaN\b/.test(sv)) pBadAttrs.push(`${tag}.${k}=${sv}`); this.attrs[k] = sv; },
      appendChild(c) { this.children.push(c); return c; },
      get firstChild() { return this.children[0]; },
      getTotalLength() { return 100; },
      getPointAtLength() { return { x: 10, y: 20 }; }
    };
  }
  const pDoc = { getElementById(id) { return pById[id] || (pById[id] = mkEl2('div')); }, createElement: mkEl2, createElementNS: (ns, t) => mkEl2(t) };
  const pWin = { document: pDoc, matchMedia: () => ({ matches: false }), requestAnimationFrame: () => {} };
  pWin.window = pWin;
  vm.runInNewContext(pScript[1], pWin, { filename: 'example-pump/page2d.html' });
  // Case 0 drop 'dp' -> na; verify zero H-Q curve paths, no 0.0 m3/h in SVG texts, zero NaN attrs
  pWin.SIM.go(0); pWin.SIM.setPar('dp', undefined); pWin.SIM.seek(5);
  assert(pWin.SIM.state().O.v === 'na', 'example-pump page2d case 0 drop dp: expected na');
  const pCurves = pDoc.getElementById('curve').children.filter(c => c.tagName === 'path');
  assert(pCurves.length === 0, `example-pump page2d drew ${pCurves.length} H-Q curve path(s) under na`);
  const stageTexts = pDoc.getElementById('stage').children.filter(c => c.tagName === 'text').map(c => c.textContent);
  assert(!stageTexts.some(tx => /0\.0 m³\/h/.test(tx)), `example-pump page2d showed 0.0 m³/h under na: ${stageTexts.join(' | ')}`);
  assert(pBadAttrs.length === 0, `example-pump page2d wrote NaN attrs: ${pBadAttrs.join(', ')}`);
  console.log(`  [EXAMPLE & PUMP 2D/3D NA & NO-ISO SIZE OK] W-101=${byLn['W-101'][3]}, W-102=${byLn['W-102'][3]}`);
}

function testEngine3dHelpersAndDefaults(tmpBase) {
  const e3d = fs.readFileSync(path.join(ROOT, 'assets', 'engine3d.html'), 'utf8');
  const m1 = e3d.match(/const fmtSz=([^\n]+);/);
  const m2 = e3d.match(/const parseNps=([^\n]+);/);
  assert(!!m1 && !!m2, 'engine3d.html: fmtSz or parseNps missing');
  const hctx = {};
  vm.runInNewContext(`var fmtSz=${m1[1]}; var parseNps=${m2[1]};`, hctx);
  assert(hctx.fmtSz('50') === '50', `engine3d fmtSz('50') should stay '50', got '${hctx.fmtSz('50')}'`);
  assert(hctx.fmtSz('DN50') === 'DN50' && hctx.fmtSz('2"') === '2"', 'engine3d fmtSz should preserve DN50 and 2"');
  assert(Math.abs(hctx.parseNps('1-1/2"') - 1.5) < 1e-6, `engine3d parseNps('1-1/2"') expected 1.5, got ${hctx.parseNps('1-1/2"')}`);
  assert(Math.abs(hctx.parseNps('3/4"') - 0.75) < 1e-6, `engine3d parseNps('3/4"') expected 0.75, got ${hctx.parseNps('3/4"')}`);
  assert(hctx.parseNps('DN50') === 0, `engine3d parseNps('DN50') expected 0, got ${hctx.parseNps('DN50')}`);

  // pack.ps1 without geometry_mode must conservatively default to 'schematic' (not promote csv_lines to 'iso')
  const defDir = path.join(tmpBase, 'pack-default-mode');
  copyDir(path.join(ROOT, 'assets', 'example-pump'), defDir);
  const jPath = path.join(defDir, 'job.json');
  const jObj = JSON.parse(fs.readFileSync(jPath, 'utf8'));
  delete jObj.geometry_mode;
  fs.writeFileSync(jPath, JSON.stringify(jObj, null, 2), 'utf8');
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', IMPORT_CSV, '-Job', jPath], { encoding: 'utf8' });
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PACK, '-Job', jPath, '-Only3D'], { encoding: 'utf8' });
  const html3d = fs.readFileSync(path.resolve(defDir, jObj.page3d.out), 'utf8');
  assert(html3d.includes("GEO_MODE='schematic'"), 'pack.ps1 without geometry_mode must default to schematic (L1)');
}

function expectPsFail(args, pattern, label) {
  let ok = false;
  let msg = '';
  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { stdio: 'pipe', encoding: 'utf8' });
  } catch (e) {
    msg = String(e.stderr || e.stdout || e.message);
    ok = pattern.test(msg);
  }
  assert(ok, `${label} (output: ${msg.slice(0, 160)})`);
}

function testNegativeGuards(tmpBase) {
  // 1. Drive-relative path in common.ps1
  const badJob = path.join(tmpBase, 'bad_job.json');
  fs.writeFileSync(badJob, JSON.stringify({ work: 'C:relwork', origin: [0, 0, 0] }), 'utf8');
  expectPsFail(
    ['-Command', `. '${path.join(ROOT, 'scripts', 'common.ps1')}'; Read-Job '${badJob}'`],
    /drive-relative/i,
    'common.ps1 should reject drive-relative path C:relwork'
  );

  // 2. CSV mixed unit rejection
  const mixDir = path.join(tmpBase, 'csv-mix');
  fs.mkdirSync(mixDir, { recursive: true });
  fs.writeFileSync(path.join(mixDir, 'job.json'), JSON.stringify({ work: 'work', length_unit: 'm', origin: [0, 0, 0] }), 'utf8');
  fs.writeFileSync(path.join(mixDir, 'lines.csv'), 'line_id,size_raw,points,unit\nP-1,DN50,"0,0,0;5,0,0",mm\n', 'utf8');
  expectPsFail(
    ['-File', IMPORT_CSV, '-Job', path.join(mixDir, 'job.json')],
    /disagrees with job\.json length_unit/i,
    'import_csv.ps1 should reject mixed units'
  );

  // 3. CSV Int16 +/-32.7 m bounds rejection (no silent clipping)
  const clipDir = path.join(tmpBase, 'csv-clip');
  fs.mkdirSync(clipDir, { recursive: true });
  fs.writeFileSync(path.join(clipDir, 'job.json'), JSON.stringify({ work: 'work', length_unit: 'm', origin: [0, 0, 0] }), 'utf8');
  fs.writeFileSync(path.join(clipDir, 'lines.csv'), 'line_id,size_raw,points,unit\nP-1,DN50,"0,0,0;5,0,0",m\n', 'utf8');
  fs.writeFileSync(path.join(clipDir, 'equip.csv'), 'equip_id,group,type,x,y,z,dx,dy,dz,unit\nTK-FAR,TK,box,40,0,0,2,2,2,m\n', 'utf8');
  expectPsFail(
    ['-File', IMPORT_CSV, '-Job', path.join(clipDir, 'job.json')],
    /exceeds Int16 mesh limit/i,
    'import_csv.ps1 should reject equip > +/-32.7 m instead of silently clipping'
  );

  // 4. Navisworks missing path, empty/whitespace model, stubbed STA picker, pick_model guards & detect_nwd_env
  const nwDir = path.join(tmpBase, 'nw-miss');
  fs.mkdirSync(nwDir, { recursive: true });
  fs.writeFileSync(path.join(nwDir, 'job.json'), JSON.stringify({ work: 'work', origin: [0, 0, 0], navisworks_dir: path.join(nwDir, 'nonexistent') }), 'utf8');
  expectPsFail(
    ['-File', NW_RUN, '-Job', path.join(nwDir, 'job.json'), '-Mode', 'find', '-Tokens', 'P-1', '-NoDialog'],
    /NAVISWORKS_DIR/i,
    'nw_run.ps1 should give actionable message when Navisworks Manage is missing'
  );
  const fakeNw = path.join(tmpBase, 'fake-nw');
  fs.mkdirSync(fakeNw, { recursive: true });
  fs.writeFileSync(path.join(fakeNw, 'Autodesk.Navisworks.Automation.dll'), '');
  const fakeNwd = path.join(nwDir, '示例 模型.nwd');
  const fakeNwd2 = path.join(nwDir, 'Unit 02 工艺.nwd');
  fs.writeFileSync(fakeNwd, 'dummy1');
  fs.writeFileSync(fakeNwd2, 'dummy2');

  // Empty & whitespace model: detect_nwd_env.ps1 strictly read-only & nw_run.ps1 fails fast by default (chat-first, no popup)
  const jobWs = path.join(nwDir, 'job_ws.json');
  fs.writeFileSync(jobWs, JSON.stringify({ work: 'work_ro', origin: [0, 0, 0], model: '   ', models: ['  '], navisworks_dir: fakeNw }), 'utf8');
  const envWsRaw = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1'), '-Job', jobWs],
    { encoding: 'utf8' }
  );
  const envWs = JSON.parse(envWsRaw);
  assert(!fs.existsSync(path.join(nwDir, 'work_ro')), 'detect_nwd_env.ps1 must be strictly read-only (created work_ro!)');
  assert(envWs.model_configured === false && envWs.model_count === 0 && envWs.model_exists === false, `detect_nwd_env.ps1 whitespace model mismatch: ${envWsRaw}`);
  assert(envWs.nwd_mcp_install_url === 'https://github.com/bimwright/nwd-mcp', `detect_nwd_env.ps1 wrong install URL: ${envWs.nwd_mcp_install_url}`);
  assert(Array.isArray(envWs.running_navisworks) && Array.isArray(envWs.nwd_mcp_evidence) && Array.isArray(envWs.model_paths), 'detect_nwd_env.ps1 arrays check failed');
  // Default nw_run.ps1 (no -UseDialog) must fail fast asking in chat instead of opening a GUI dialog
  expectPsFail(
    ['-File', NW_RUN, '-Job', jobWs, '-Mode', 'find', '-Tokens', 'P-1'],
    /model path is not specified.*chat/i,
    'nw_run.ps1 default (without -UseDialog) should fail fast for chat selection'
  );
  // Multi-model job.json resolution, deduplication, and missing_models reporting
  const jobMulti = path.join(nwDir, 'job_multi.json');
  fs.writeFileSync(jobMulti, JSON.stringify({ work: 'work_multi', origin: [0, 0, 0], model: fakeNwd, models: [fakeNwd, fakeNwd2], navisworks_dir: fakeNw }), 'utf8');
  const envMulti = JSON.parse(execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1'), '-Job', jobMulti],
    { encoding: 'utf8' }
  ));
  assert(envMulti.model_configured === true && envMulti.model_count === 2 && envMulti.all_models_exist === true && envMulti.missing_models.length === 0, `detect_nwd_env.ps1 multi-model mismatch: ${JSON.stringify(envMulti)}`);
  expectPsFail(
    ['-File', NW_RUN, '-Job', jobMulti, '-Mode', 'find', '-Tokens', 'P-1'],
    /compile failed/i,
    'nw_run.ps1 with valid multi-model job.json should validate all models and reach compile'
  );
  const jobMultiMiss = path.join(nwDir, 'job_multi_miss.json');
  fs.writeFileSync(jobMultiMiss, JSON.stringify({ work: 'work_multi', origin: [0, 0, 0], models: [fakeNwd, path.join(nwDir, 'nope.nwd')], navisworks_dir: fakeNw }), 'utf8');
  const envMultiMiss = JSON.parse(execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1'), '-Job', jobMultiMiss],
    { encoding: 'utf8' }
  ));
  assert(envMultiMiss.all_models_exist === false && envMultiMiss.missing_models.length === 1, `detect_nwd_env.ps1 missing_models check failed: ${JSON.stringify(envMultiMiss)}`);
  expectPsFail(
    ['-File', NW_RUN, '-Job', jobMultiMiss, '-Mode', 'find', '-Tokens', 'P-1'],
    /model file not found/i,
    'nw_run.ps1 should reject multi-model list when one file is missing'
  );
  expectPsFail(
    ['-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1'), '-Job', path.join(nwDir, 'does_not_exist.json')],
    /job file not found/i,
    'detect_nwd_env.ps1 should error on missing -Job file'
  );
  // detect_nwd_env.ps1 false-positive guard: isolated USERPROFILE with non-mcpServers path text "nwd-mcp-notes"
  const isoHome = path.join(tmpBase, 'iso-home');
  const isoApp = path.join(tmpBase, 'iso-app');
  const isoLocal = path.join(tmpBase, 'iso-local');
  fs.mkdirSync(isoHome, { recursive: true }); fs.mkdirSync(isoApp, { recursive: true }); fs.mkdirSync(isoLocal, { recursive: true });
  fs.writeFileSync(path.join(isoHome, '.claude.json'), JSON.stringify({ projects: { 'D:/docs/nwd-mcp-notes': {} }, mcpServers: {} }), 'utf8');
  const envIso1 = JSON.parse(execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1')],
    { encoding: 'utf8', env: Object.assign({}, process.env, { USERPROFILE: isoHome, APPDATA: isoApp, LOCALAPPDATA: isoLocal }) }
  ));
  assert(envIso1.client_configured === false && envIso1.nwd_mcp_installed === false, `detect_nwd_env.ps1 false positive on project path: ${JSON.stringify(envIso1)}`);
  fs.writeFileSync(path.join(isoHome, '.claude.json'), JSON.stringify({ mcpServers: { 'nwd-mcp': { command: 'nwd-mcp.exe' } } }), 'utf8');
  const envIso2 = JSON.parse(execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1')],
    { encoding: 'utf8', env: Object.assign({}, process.env, { USERPROFILE: isoHome, APPDATA: isoApp, LOCALAPPDATA: isoLocal }) }
  ));
  assert(envIso2.client_configured === true && envIso2.nwd_mcp_partial === true && envIso2.nwd_mcp_installed === false, `detect_nwd_env.ps1 partial detection failed: ${JSON.stringify(envIso2)}`);
  // Case-insensitive duplicate keys + project-level mcpServers fallback check
  fs.writeFileSync(path.join(isoHome, '.claude.json'), '{"projects":{"D:/Work":{},"d:/work":{"mcpServers":{"nwd-mcp":{"command":"nwd-mcp.exe"}}}}}', 'utf8');
  const envIso3 = JSON.parse(execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'detect_nwd_env.ps1')],
    { encoding: 'utf8', env: Object.assign({}, process.env, { USERPROFILE: isoHome, APPDATA: isoApp, LOCALAPPDATA: isoLocal }) }
  ));
  assert(envIso3.client_configured === true && envIso3.config_warnings.length > 0, `detect_nwd_env.ps1 duplicate-key/project-level fallback failed: ${JSON.stringify(envIso3)}`);

  // Directory passed as model path must be rejected by nw_run.ps1
  const jobDirModel = path.join(nwDir, 'job_dirmodel.json');
  fs.writeFileSync(jobDirModel, JSON.stringify({ work: 'work', origin: [0, 0, 0], model: nwDir, navisworks_dir: fakeNw }), 'utf8');
  expectPsFail(
    ['-File', NW_RUN, '-Job', jobDirModel, '-Mode', 'find', '-Tokens', 'P-1'],
    /model file not found \(or path is a directory\)/i,
    'nw_run.ps1 should reject directory passed as model'
  );

  // pick_model.ps1 argument validation guards
  expectPsFail(['-File', path.join(ROOT, 'scripts', 'pick_model.ps1'), '-NoDialog'], /Interactive file picker disabled/i, 'pick_model.ps1 -NoDialog should fail fast');
  expectPsFail(['-File', path.join(ROOT, 'scripts', 'pick_model.ps1'), '-SaveToJob'], /-SaveToJob requires -Job/i, 'pick_model.ps1 -SaveToJob without -Job should fail');
  expectPsFail(['-File', path.join(ROOT, 'scripts', 'pick_model.ps1'), '-Job', path.join(nwDir, 'missing.json'), '-SaveToJob'], /job file not found/i, 'pick_model.ps1 missing -Job should fail before GUI');

  // Test REAL pick_model.ps1 (replacing ONLY $res=$dlg.ShowDialog($owner)) -> nw_run.ps1 -UseDialog STA integration (single & multi-file)
  const stubDir = path.join(tmpBase, 'nw-stub-scripts');
  fs.mkdirSync(stubDir, { recursive: true });
  for (const sf of ['common.ps1', 'nw_run.ps1', 'NwSim.cs']) {
    fs.copyFileSync(path.join(ROOT, 'scripts', sf), path.join(stubDir, sf));
  }
  const realPickSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'pick_model.ps1'), 'utf8');
  const showDlgLine = '$res=$dlg.ShowDialog($owner)';
  assert(realPickSrc.includes(showDlgLine), 'pick_model.ps1 missing expected ShowDialog line for real-script test');
  // Single file pick
  const okPickSrc = '\uFEFF' + realPickSrc.replace(
    showDlgLine,
    `$dlg.FileName='${fakeNwd.replace(/'/g, "''")}'; $res=[System.Windows.Forms.DialogResult]::OK`
  );
  fs.writeFileSync(path.join(stubDir, 'pick_model.ps1'), okPickSrc, 'utf8');
  for (const [tag, jobData] of [
    ['empty', { work: 'work', origin: [0, 0, 0], model: '', navisworks_dir: fakeNw }],
    ['omitted', { work: 'work', origin: [0, 0, 0], navisworks_dir: fakeNw }]
  ]) {
    const jp = path.join(nwDir, `job_sta_${tag}.json`);
    fs.writeFileSync(jp, JSON.stringify(jobData), 'utf8');
    expectPsFail(
      ['-STA', '-File', path.join(stubDir, 'nw_run.ps1'), '-Job', jp, '-Mode', 'find', '-Tokens', 'P-1', '-UseDialog'],
      /compile failed/i,
      `real pick_model.ps1 + nw_run.ps1 -UseDialog STA (${tag} model) should pass model check and reach compile`
    );
    const saved = JSON.parse(fs.readFileSync(jp, 'utf8'));
    assert(saved.model === fakeNwd, `real pick_model.ps1 + nw_run.ps1 -UseDialog STA (${tag} model) should persist picked model to job.json (got: ${saved.model})`);
  }
  // Multi-file pick via -MultiSelect -> saves models[]
  const multiPickSrc = '\uFEFF' + realPickSrc.replace(
    'if($MultiSelect -and $dlg.FileNames -and $dlg.FileNames.Length -gt 0){$picked=@($dlg.FileNames)}',
    `if($MultiSelect){$picked=@('${fakeNwd.replace(/'/g, "''")}','${fakeNwd2.replace(/'/g, "''")}')}`
  ).replace(showDlgLine, '$res=[System.Windows.Forms.DialogResult]::OK');
  fs.writeFileSync(path.join(stubDir, 'pick_model.ps1'), multiPickSrc, 'utf8');
  const jpMultiPick = path.join(nwDir, 'job_sta_multipick.json');
  fs.writeFileSync(jpMultiPick, JSON.stringify({ work: 'work', origin: [0, 0, 0], navisworks_dir: fakeNw }), 'utf8');
  expectPsFail(
    ['-STA', '-File', path.join(stubDir, 'nw_run.ps1'), '-Job', jpMultiPick, '-Mode', 'find', '-Tokens', 'P-1', '-UseDialog'],
    /compile failed/i,
    'real pick_model.ps1 -MultiSelect + nw_run.ps1 -UseDialog should accept multiple models and reach compile'
  );
  const savedMulti = JSON.parse(fs.readFileSync(jpMultiPick, 'utf8'));
  assert(Array.isArray(savedMulti.models) && savedMulti.models.length === 2 && savedMulti.models[0] === fakeNwd && savedMulti.models[1] === fakeNwd2, `multi-select should persist models[] to job.json (got: ${JSON.stringify(savedMulti)})`);
  // Cancel pick
  const cancelPickSrc = realPickSrc.replace(showDlgLine, '$res=[System.Windows.Forms.DialogResult]::Cancel');
  fs.writeFileSync(path.join(stubDir, 'pick_model.ps1'), cancelPickSrc, 'utf8');
  const jpCan = path.join(nwDir, 'job_sta_cancel.json');
  fs.writeFileSync(jpCan, JSON.stringify({ work: 'work', origin: [0, 0, 0], model: '', navisworks_dir: fakeNw }), 'utf8');
  expectPsFail(
    ['-STA', '-File', path.join(stubDir, 'nw_run.ps1'), '-Job', jpCan, '-Mode', 'find', '-Tokens', 'P-1', '-UseDialog'],
    /dialog cancelled/i,
    'real pick_model.ps1 Cancel + nw_run.ps1 -UseDialog STA should fail with dialog cancelled'
  );

  // 5. build3d.ps1 Int16 +/-32.767 m overflow rejects by default, succeeds with -AllowClip
  const bldDir = path.join(tmpBase, 'bld-clip');
  fs.mkdirSync(path.join(bldDir, 'work', 'geo', 'lines'), { recursive: true });
  function mkRec(name, pts) {
    const nb = Buffer.from(name, 'utf8');
    const fl = new Float32Array(pts);
    const b = Buffer.concat([Buffer.from([nb.length]), nb, Buffer.alloc(4), Buffer.from(fl.buffer)]);
    b.writeInt32LE(fl.length, 1 + nb.length);
    return b;
  }
  // A DN50 pipe near origin + a fitting (non-Pipe, goes into BLD.Add Int16 mesh) at x=40m (> 32.767m)
  const rPipe = 0.03015;
  const pipePts = [];
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
    const y0 = Math.cos(a0) * rPipe, z0 = Math.sin(a0) * rPipe, y1 = Math.cos(a1) * rPipe, z1 = Math.sin(a1) * rPipe;
    pipePts.push(0, y0, z0, 5, y0, z0, 5, y1, z1, 0, y0, z0, 5, y1, z1, 0, y1, z1);
  }
  fs.writeFileSync(
    path.join(bldDir, 'work', 'geo', 'lines', 'W-101.bin'),
    Buffer.concat([
      mkRec('DN50-W-101|Pipe-1', pipePts),
      mkRec('DN50-W-101|Valve-1', [40, 0, 0, 40.5, 0.2, 0, 40.5, 0, 0.2])
    ])
  );
  const bldJob = path.join(bldDir, 'job.json');
  fs.writeFileSync(bldJob, JSON.stringify({
    work: 'work', origin: [0, 0, 0], line_regex: '^W-', equip: [],
    routes: [{ name: 'r1', lines: 'W-101', from: [0, 0, 0], to: [5, 0, 0] }]
  }), 'utf8');
  expectPsFail(
    ['-File', path.join(ROOT, 'scripts', 'build3d.ps1'), '-Job', bldJob],
    /32\.767|AllowClip/i,
    'build3d.ps1 should reject Int16 > +/-32.767 m coordinates by default'
  );
  const bldOk = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'build3d.ps1'), '-Job', bldJob, '-AllowClip'],
    { encoding: 'utf8' }
  );
  assert(/WARNING \(-AllowClip\)/.test(bldOk), `build3d.ps1 -AllowClip should succeed with warning (got: ${bldOk})`);
}

function testDnTable() {
  const out = execFileSync(
    'powershell',
    [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      `. '${path.join(ROOT, 'scripts', 'common.ps1')}'; Add-Type -Path '${path.join(ROOT, 'scripts', 'NET.cs')}' -ReferencedAssemblies System.Core; ` +
      `$nps=0.0;$od=0.0;$raw=''; $ok1=[NET]::ParseSize('DN50-P-101|Pipe-1',[ref]$nps,[ref]$od,[ref]$raw); $raw1=$raw; ` +
      `$od1=[math]::Round($od*1000,1); $psOd=Get-PipeOdMm 'DN50'; ` +
      `$okBad=[NET]::ParseSize('M50-P-101|Pipe-1',[ref]$nps,[ref]$od,[ref]$raw); ` +
      `"ok1=$ok1 raw=$raw1 od1=$od1 psOd=$psOd okBad=$okBad"`
    ],
    { encoding: 'utf8' }
  ).trim();
  assert(out.includes('ok1=True') && out.includes('raw=DN50') && out.includes('od1=60.3') && out.includes('psOd=60.3') && out.includes('okBad=False'), `DN table check failed: ${out}`);
  console.log(`  [DN TABLE OK] ${out}`);
}

function main() {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'pfs-verify-'));
  try {
    console.log('1. Testing pack.ps1 (-Only2D & CSV 3D) ...');
    testPack2D('starter', tmpBase);
    testPack2D('example', tmpBase);
    testPack2D('example-pump', tmpBase);
    testPack3DCsv('example-pump', tmpBase);

    console.log('2. Testing calc.js guardrails & regression ...');
    testCalcSuite('starter', {
      expectedVerdicts: ['ok', 'edge', 'fail'],
      custom(ctx) {
        const pEdge = { dp: 150, head: 130, set: 140 };
        const oEdge = ctx.calc(0, pEdge, 1);
        const wEdge = ctx.why(0, pEdge, oEdge, 1);
        assert(oEdge.v === 'edge', `starter head=130/set=140 expected 'edge', got '${oEdge.v}'`);
        assert(!/压力关系成立/.test(wEdge[0]), `starter head=130/set=140 contradictory text: ${wEdge[0]}`);
        const pRel = { dp: 150, head: 160, set: 140 };
        const oRel = ctx.calc(1, pRel, 1);
        assert(oRel.v === 'edge' && oRel.relProtected, `starter relief case expected protected edge, got '${oRel.v}'`);
      }
    });

    testCalcSuite('example', {
      expectedVerdicts: ['ok', 'edge', 'ok', 'fail', 'edge', 'fail', 'fail', 'fail', 'fail', 'edge', 'fail'],
      caseRequiredKeys(c) {
        if (c.k === 'heat') return ['pfw', 'loss', 'T', 'dT'];
        if (c.k === 'auto') return ['hdr', 'pfw', 'set', 'T'];
        if (c.k === 'cl') return ['q', 'sg', 'goal', 'pfw', 'set'];
        if (c.k === 'gas') return ['vg', 'q', 'pfw', 'set'];
        if (c.k === 'fill') return ['q', 'pfw', 'set'];
        return ['q', 'pfw', 'set', 'T', 'sg'];
      }
    });

    testCalcSuite('example-pump', {
      expectedVerdicts: ['ok', 'fail', 'fail', 'edge', 'fail', 'fail'],
      caseRequiredKeys(c) {
        if (c.mode === 'blocked') return ['hs', 'h0', 'pset', 'dp'];
        return ['hs', 'z2', 'p2', 'cvdp', 'T', 'h0', 'qmin', 'qrec', 'npshr', 'pset', 'dp', 'sf'];
      },
      custom(ctx) {
        // Coupled pump + recirculation operating point exact intersection check across Case 0 & Case 2
        for (const ci of [0, 2]) {
          for (const qr of [0, 5, 10, 12, 15, 22, 30]) {
            const pp = Object.assign(ctx.def(ci), { qrec: qr });
            const oo = ctx.calc(ci, pp, 1);
            if (!oo.noFlow) {
              const hp = ctx.pumpH(pp.h0, oo.qProc + qr);
              const hs = ctx.sysH(oo.hStatEff, oo.qProc);
              assert(Math.abs(hp - hs) < 1e-6, `example-pump case ${ci} qrec=${qr}: curve mismatch hp=${hp} vs hs=${hs}`);
            } else {
              assert(oo.qProc === 0 && ctx.pumpH(pp.h0, qr) <= oo.hStatEff + 1e-9, `example-pump case ${ci} qrec=${qr}: noFlow invariant broken`);
            }
          }
        }
        // Case 0 with qrec=30 must yield coupled qProc ≈ 39.45 (not uncoupled 62.6)
        const o0 = ctx.calc(0, Object.assign(ctx.def(0), { qrec: 30 }), 1);
        assert(Math.abs(o0.qProc - 39.45) < 0.1, `example-pump Case 0 qrec=30 expected qProc≈39.45, got ${o0.qProc}`);
        // Case 2 with qrec=12 resolves lowFlow with positive forward flow
        const o2ok = ctx.calc(2, Object.assign(ctx.def(2), { qrec: 12 }), 1);
        assert(!o2ok.noFlow && o2ok.qProc > 0 && !o2ok.lowFlow, `example-pump Case 2 qrec=12 expected positive forward flow & !lowFlow, got qProc=${o2ok.qProc}, qPump=${o2ok.qPump}`);
        // Case 2 with qrec=25 drops head below H_stat_eff -> noFlow (fail)
        const o2nf = ctx.calc(2, Object.assign(ctx.def(2), { qrec: 25 }), 1);
        assert(o2nf.noFlow && o2nf.v === 'fail', `example-pump Case 2 qrec=25 expected noFlow fail, got ${o2nf.v}`);
      }
    });

    console.log('3. Testing scene.js & page2d.html na coupling ...');
    testStarterScene();
    testExampleSceneAnd2DNa(tmpBase);

    console.log('4. Testing DN/NPS table, engine3d helpers & negative guardrails ...');
    testDnTable();
    testEngine3dHelpersAndDefaults(tmpBase);
    testNegativeGuards(tmpBase);

    console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

main();
