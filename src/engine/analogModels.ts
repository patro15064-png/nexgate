/**
 * SPICE-accurate non-linear semiconductor companion models and device physics
 * for NexGate's crash-proof Modified Nodal Analysis (MNA) solver.
 */

export const VT_THERMAL = 0.025856; // kT/q at 300.15 K
export const GMIN_CONDUCTANCE = 1e-12; // Minimum diagonal conductance to ground (1e-12 S)

export function clampExpArg(arg: number, minArg = -80, maxArg = 40): number {
  if (!Number.isFinite(arg)) return 0;
  return Math.max(minArg, Math.min(maxArg, arg));
}

/**
 * SPICE3 pnjlim voltage limiting for P-N junctions: prevents exponential blow-up
 * during Newton-Raphson iterations across forward turn-on and reverse breakdown.
 */
export function pnjlim(vNew: number, vOld: number, vt: number, vCrit: number): number {
  if (!Number.isFinite(vNew)) return Number.isFinite(vOld) ? vOld : 0;
  const safeVt = Math.max(1e-4, vt);
  if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * safeVt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / safeVt;
      if (arg > 0) {
        return vOld + safeVt * Math.log(arg);
      }
      return vCrit;
    }
    return safeVt * Math.log(Math.max(1e-12, vNew / safeVt));
  }
  return vNew;
}

/**
 * Symmetric voltage limiter supporting both forward junction turn-on and Zener/avalanche breakdown.
 */
export function limitJunctionVoltage(
  vNew: number,
  vOld: number,
  nVt: number,
  isCurrent: number,
  bv?: number,
  ibv?: number,
): number {
  const safeIs = Math.max(1e-18, isCurrent);
  const vCritFwd = nVt * Math.log(Math.max(1.1, nVt / (Math.SQRT2 * safeIs)));
  let limited = pnjlim(vNew, vOld, nVt, vCritFwd);

  if (bv !== undefined && bv > 0) {
    const safeIbv = Math.max(1e-9, ibv ?? 1e-3);
    const vCritRev = nVt * Math.log(Math.max(1.1, nVt / (Math.SQRT2 * safeIbv)));
    const vrNew = -(limited + bv);
    const vrOld = -(vOld + bv);
    if (vrNew > vCritRev && Math.abs(vrNew - vrOld) > 2 * nVt) {
      const vrLim = pnjlim(vrNew, vrOld, nVt, vCritRev);
      limited = -(vrLim + bv);
    }
  }
  return limited;
}

export interface DiodeCompanionResult {
  vd: number;
  id: number;
  gd: number;
  ieq: number;
  capTotal: number;
  region: 'forward' | 'reverse' | 'breakdown';
}

export function evaluateDiodeCompanion(params: {
  vd: number;
  is?: number;
  n?: number;
  bv?: number;
  ibv?: number;
  cjo?: number;
  vj?: number;
  m?: number;
  tt?: number;
}): DiodeCompanionResult {
  const is = Math.max(1e-18, params.is ?? 1e-14);
  const n = Math.max(0.25, params.n ?? 1.0);
  const nVt = n * VT_THERMAL;
  const bv = Math.max(0.5, params.bv ?? 100);
  const ibv = Math.max(1e-9, params.ibv ?? 5e-3);
  const cjo = Math.max(0, params.cjo ?? 2e-12);
  const vj = Math.max(0.2, params.vj ?? 0.7);
  const m = Math.max(0.1, Math.min(0.9, params.m ?? 0.5));
  const tt = Math.max(0, params.tt ?? 1e-9);

  const vd = params.vd;
  let id = 0;
  let gd = GMIN_CONDUCTANCE;
  let region: DiodeCompanionResult['region'] = 'reverse';

  if (vd >= -5 * nVt) {
    const expArg = clampExpArg(vd / nVt);
    const ev = Math.exp(expArg);
    id = is * (ev - 1) + GMIN_CONDUCTANCE * vd;
    gd = (is / nVt) * ev + GMIN_CONDUCTANCE;
    region = vd > 0.25 ? 'forward' : 'reverse';
  } else if (vd > -bv + 10 * nVt) {
    id = -is + GMIN_CONDUCTANCE * vd;
    gd = GMIN_CONDUCTANCE;
    region = 'reverse';
  } else {
    const revArg = clampExpArg(-(vd + bv) / nVt);
    const evRev = Math.exp(revArg);
    id = -is - ibv * evRev + GMIN_CONDUCTANCE * vd;
    gd = (ibv / nVt) * evRev + GMIN_CONDUCTANCE;
    region = -vd >= bv - 0.15 ? 'breakdown' : 'reverse';
  }

  let capJ = 0;
  if (cjo > 0) {
    if (vd < 0.5 * vj) {
      capJ = cjo * Math.pow(Math.max(1e-3, 1 - vd / vj), -m);
    } else {
      const f1 = Math.pow(0.5, -(1 + m));
      capJ = cjo * f1 * (1 - 0.5 * (1 + m) + (m * vd) / vj);
    }
  }
  const capDiff = tt * Math.max(0, gd - GMIN_CONDUCTANCE);

  return {
    vd,
    id,
    gd,
    ieq: id - gd * vd,
    capTotal: capJ + capDiff,
    region,
  };
}

export interface ThreeTerminalCompanion {
  /** Current entering each terminal [pin0, pin1, pin2] */
  currents: [number, number, number];
  /** 3x3 Jacobian matrix dI_i / dV_j */
  jacobian: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  /** Clamped evaluation terminal voltages matching `currents` & `jacobian` */
  vEval: [number, number, number];
  wasLimited: boolean;
  operatingRegion: string;
  vLim0: number;
  vLim1: number;
  c01?: number;
  c02?: number;
}

/**
 * Full Ebers-Moll BJT model with Early-effect Vaf for both NPN (+1) and PNP (-1).
 * Terminal order: [B, C, E].
 */
export function evaluateBjtCompanion(params: {
  vB: number;
  vC: number;
  vE: number;
  vBePrev: number;
  vBcPrev: number;
  polarity: 1 | -1;
  is?: number;
  bf?: number;
  br?: number;
  nf?: number;
  nr?: number;
  vaf?: number;
  cje?: number;
  cjc?: number;
}): ThreeTerminalCompanion {
  const p = params.polarity;
  const is = Math.max(1e-18, params.is ?? 1e-14);
  const bf = Math.max(1, params.bf ?? 100);
  const br = Math.max(0.1, params.br ?? 1);
  const nf = Math.max(0.5, params.nf ?? 1.0);
  const nr = Math.max(0.5, params.nr ?? 1.0);
  const vaf = Math.max(1, params.vaf ?? 100);
  const cje = Math.max(0, params.cje ?? 5e-12);
  const cjc = Math.max(0, params.cjc ?? 2e-12);

  const nfVt = nf * VT_THERMAL;
  const nrVt = nr * VT_THERMAL;

  const vBeRaw = p * (params.vB - params.vE);
  const vBcRaw = p * (params.vB - params.vC);

  const vBe = limitJunctionVoltage(vBeRaw, params.vBePrev, nfVt, is);
  const vBc = limitJunctionVoltage(vBcRaw, params.vBcPrev, nrVt, is);
  const wasLimited = Math.abs(vBe - vBeRaw) > 1e-6 || Math.abs(vBc - vBcRaw) > 1e-6;
  const vEEval = params.vE;
  const vBEval = vEEval + p * vBe;
  const vCEval = vBEval - p * vBc;

  const evBe = Math.exp(clampExpArg(vBe / nfVt));
  const evBc = Math.exp(clampExpArg(vBc / nrVt));

  const iF = is * (evBe - 1);
  const iR = is * (evBc - 1);
  const gF = (is / nfVt) * evBe + GMIN_CONDUCTANCE;
  const gR = (is / nrVt) * evBc + GMIN_CONDUCTANCE;

  const earlyRaw = 1 - vBc / vaf;
  const earlyFactor = Math.max(0.1, earlyRaw);
  const dEarlyDvBc = earlyRaw > 0.1 ? -1 / vaf : 0;

  const iTrans = (iF - iR) * earlyFactor;
  const dITransDvBe = gF * earlyFactor;
  const dITransDvBc = -gR * earlyFactor + (iF - iR) * dEarlyDvBc;

  const iCmag = iTrans - iR / br;
  const iBmag = iF / bf + iR / br;
  const iEmag = -(iCmag + iBmag);

  const gPi = gF / bf;
  const gMu = gR / br;

  // d(iBmag)/dvBe = gPi, d(iBmag)/dvBc = gMu
  // d(iCmag)/dvBe = dITransDvBe, d(iCmag)/dvBc = dITransDvBc - gMu
  // Since dvBe/dV = p*[1, 0, -1], dvBc/dV = p*[1, -1, 0], and I_pin = p*i_mag => p*p = 1
  const jBB = gPi + gMu + GMIN_CONDUCTANCE;
  const jBC = -gMu;
  const jBE = -gPi;

  const gCe = dITransDvBe;
  const gCc = -(dITransDvBc - gMu) + GMIN_CONDUCTANCE;
  const jCB = dITransDvBe + (dITransDvBc - gMu);
  const jCC = gCc;
  const jCE = -gCe;

  const jEB = -(jBB + jCB);
  const jEC = -(jBC + jCC);
  const jEE = -(jBE + jCE) + GMIN_CONDUCTANCE;

  let region = 'cutoff';
  if (vBe > 0.35 && vBc < 0.2) region = 'active';
  else if (vBe > 0.35 && vBc >= 0.2) region = 'saturation';
  else if (vBe <= 0.35 && vBc > 0.35) region = 'reverse';

  return {
    currents: [p * iBmag, p * iCmag, p * iEmag],
    jacobian: [
      [jBB, jBC, jBE],
      [jCB, jCC, jCE],
      [jEB, jEC, jEE],
    ],
    vEval: [vBEval, vCEval, vEEval],
    wasLimited,
    operatingRegion: region,
    vLim0: vBe,
    vLim1: vBc,
    c01: cjc,
    c02: cje,
  };
}

/**
 * Shichman-Hodges Level-1/2 MOSFET model supporting Enhancement NMOS (+1),
 * Enhancement PMOS (-1), and Depletion NMOS (+1, Vth < 0), with source-drain symmetry.
 * Terminal order: [G, D, S].
 */
export function evaluateMosfetCompanion(params: {
  vG: number;
  vD: number;
  vS: number;
  vGsPrev: number;
  polarity: 1 | -1;
  vth?: number;
  kp?: number;
  w?: number;
  l?: number;
  lambda?: number;
  cgs?: number;
  cgd?: number;
}): ThreeTerminalCompanion {
  const p = params.polarity;
  const defaultVth = p === 1 ? 1.5 : -1.5;
  const vthRaw = params.vth ?? defaultVth;
  const vthEff = p * vthRaw;
  const kp = Math.max(1e-7, params.kp ?? 2e-3);
  const w = Math.max(0.05, params.w ?? 10);
  const l = Math.max(0.05, params.l ?? 1);
  const beta = kp * (w / l);
  const lambda = Math.max(0, params.lambda ?? 0.02);
  const cgs = Math.max(0, params.cgs ?? 2e-12);
  const cgd = Math.max(0, params.cgd ?? 5e-13);

  const vdsSigned = p * (params.vD - params.vS);
  const swapped = vdsSigned < 0;
  const vEffS = swapped ? params.vD : params.vS;
  const vds = Math.abs(vdsSigned);

  const vgsRaw = p * (params.vG - vEffS);
  let vgs = vgsRaw;
  const dv = vgs - params.vGsPrev;
  let wasLimited = false;
  if (Math.abs(dv) > 2.5) {
    vgs = params.vGsPrev + Math.sign(dv) * 2.5;
    wasLimited = true;
  }
  const vGEval = vEffS + p * vgs;

  const vov = vgs - vthEff;
  const gdsMin = 1e-9;

  let id = 0;
  let gm = 0;
  let gds = gdsMin;
  let region = 'cutoff';

  if (vov <= 0) {
    id = gdsMin * vds;
    gm = 0;
    gds = gdsMin;
    region = 'cutoff';
  } else if (vds < vov) {
    const ch = 1 + lambda * vds;
    id = beta * (vov * vds - 0.5 * vds * vds) * ch + gdsMin * vds;
    gm = beta * vds * ch;
    gds =
      beta * (vov - vds) * ch +
      beta * lambda * (vov * vds - 0.5 * vds * vds) +
      gdsMin;
    region = 'triode';
  } else {
    const ch = 1 + lambda * vds;
    id = 0.5 * beta * vov * vov * ch + gdsMin * vds;
    gm = beta * vov * ch;
    gds = 0.5 * beta * lambda * vov * vov + gdsMin;
    region = 'saturation';
  }

  // Currents entering [G, D, S]
  const iEffD = p * id;
  const iEffS = -p * id;

  // Jacobian entries on [G, effD, effS]
  const jEffDG = gm;
  const jEffDD = gds;
  const jEffDS = -(gm + gds);
  const jEffSG = -gm;
  const jEffSD = -gds;
  const jEffSS = gm + gds;

  if (!swapped) {
    return {
      currents: [0, iEffD, iEffS],
      jacobian: [
        [GMIN_CONDUCTANCE, 0, 0],
        [jEffDG, jEffDD, jEffDS],
        [jEffSG, jEffSD, jEffSS],
      ],
      vEval: [vGEval, params.vD, params.vS],
      wasLimited,
      operatingRegion: region,
      vLim0: vgs,
      vLim1: vds,
      c01: cgd,
      c02: cgs,
    };
  }

  // Remap [G, effD(=S), effS(=D)] back to [G, D, S]
  return {
    currents: [0, iEffS, iEffD],
    jacobian: [
      [GMIN_CONDUCTANCE, 0, 0],
      [jEffSG, jEffSS, jEffSD],
      [jEffDG, jEffDS, jEffDD],
    ],
    vEval: [vGEval, params.vD, params.vS],
    wasLimited,
    operatingRegion: region,
    vLim0: vgs,
    vLim1: vds,
    c01: cgs,
    c02: cgd,
  };
}

/**
 * Square-law JFET companion model (N-JFET polarity +1, P-JFET polarity -1) with gate junction diode.
 * Terminal order: [G, D, S].
 */
export function evaluateJfetCompanion(params: {
  vG: number;
  vD: number;
  vS: number;
  vGsPrev: number;
  polarity: 1 | -1;
  vp?: number;
  idss?: number;
  lambda?: number;
  cgs?: number;
  cgd?: number;
}): ThreeTerminalCompanion {
  const p = params.polarity;
  const vpAbs = Math.abs(params.vp ?? -2.5);
  const vpEff = -vpAbs; // turns off at vgs <= -|Vp|
  const idss = Math.max(1e-5, params.idss ?? 0.01);
  const lambda = Math.max(0, params.lambda ?? 0.01);
  const beta = idss / (vpAbs * vpAbs);
  const cgs = Math.max(0, params.cgs ?? 2e-12);
  const cgd = Math.max(0, params.cgd ?? 1e-12);

  const vdsSigned = p * (params.vD - params.vS);
  const swapped = vdsSigned < 0;
  const vEffS = swapped ? params.vD : params.vS;
  const vds = Math.abs(vdsSigned);
  const vgsRaw = p * (params.vG - vEffS);
  const vgs = limitJunctionVoltage(vgsRaw, params.vGsPrev, VT_THERMAL, 1e-14);
  const wasLimited = Math.abs(vgs - vgsRaw) > 1e-6;
  const vGEval = vEffS + p * vgs;

  const gsDiode = evaluateDiodeCompanion({ vd: vgs, is: 1e-14, n: 1 });
  const vov = vgs - vpEff;
  const gdsMin = 1e-9;

  let id = 0;
  let gm = 0;
  let gds = gdsMin;
  let region = 'cutoff';

  if (vov <= 0) {
    id = gdsMin * vds;
    region = 'cutoff';
  } else if (vds < vov) {
    const ch = 1 + lambda * vds;
    id = beta * (2 * vov * vds - vds * vds) * ch + gdsMin * vds;
    gm = 2 * beta * vds * ch;
    gds = 2 * beta * (vov - vds) * ch + beta * lambda * (2 * vov * vds - vds * vds) + gdsMin;
    region = 'triode';
  } else {
    const ch = 1 + lambda * vds;
    id = idss * Math.pow(1 - vgs / vpEff, 2) * ch + gdsMin * vds;
    gm = 2 * beta * vov * ch;
    gds = idss * Math.pow(1 - vgs / vpEff, 2) * lambda + gdsMin;
    region = 'saturation';
  }

  const iG = p * gsDiode.id;
  const iEffD = p * id;
  const iEffS = -(iG + iEffD);

  const gGs = gsDiode.gd;
  const jGG = gGs + GMIN_CONDUCTANCE;
  const jGS = -gGs;

  const jDG = gm;
  const jDD = gds;
  const jDS = -(gm + gds);

  const jSG = -(gGs + gm);
  const jSD = -gds;
  const jSS = gGs + gm + gds;

  if (!swapped) {
    return {
      currents: [iG, iEffD, iEffS],
      jacobian: [
        [jGG, 0, jGS],
        [jDG, jDD, jDS],
        [jSG, jSD, jSS],
      ],
      vEval: [vGEval, params.vD, params.vS],
      wasLimited,
      operatingRegion: region,
      vLim0: vgs,
      vLim1: vds,
      c01: cgd,
      c02: cgs,
    };
  }

  return {
    currents: [iG, iEffS, iEffD],
    jacobian: [
      [jGG, jGS, 0],
      [jSG, jSS, jSD],
      [jDG, jDS, jDD],
    ],
    vEval: [vGEval, params.vD, params.vS],
    wasLimited,
    operatingRegion: region,
    vLim0: vgs,
    vLim1: vds,
    c01: cgs,
    c02: cgd,
  };
}

/**
 * Finite-gain, GBW-compensated, slew-rate limited and rail-saturating Op-Amp transfer function.
 */
export function evaluateOpAmpTransfer(params: {
  vDiff: number;
  aol: number;
  vHi: number;
  vLo: number;
  gbwHz: number;
  slewRateVus: number;
  prevPoleV?: number;
  dtSec?: number;
}): { vOutTarget: number; dvOutDvDiff: number; nextPoleV: number; saturated: boolean } {
  const vHi = Math.max(params.vLo + 0.2, params.vHi);
  const vLo = params.vLo;
  const vMid = 0.5 * (vHi + vLo);
  const vSpan = 0.5 * (vHi - vLo);
  const aol = Math.max(10, params.aol);

  const arg = (aol * params.vDiff - vMid) / vSpan;
  const clampedArg = Math.max(-20, Math.min(20, arg));
  const th = Math.tanh(clampedArg);
  const sech2 = Math.max(1e-6, 1 - th * th);
  const vStatic = vMid + vSpan * th;
  const dStaticDvDiff = aol * sech2;

  if (params.dtSec !== undefined && params.dtSec > 0 && params.prevPoleV !== undefined) {
    const omegaP = (2 * Math.PI * Math.max(100, params.gbwHz)) / aol;
    const alpha = omegaP * params.dtSec;
    let nextPole = (params.prevPoleV + alpha * vStatic) / (1 + alpha);
    const maxStep = Math.max(1, params.slewRateVus) * 1e6 * params.dtSec;
    const delta = nextPole - params.prevPoleV;
    if (Math.abs(delta) > maxStep) {
      nextPole = params.prevPoleV + Math.sign(delta) * maxStep;
      return {
        vOutTarget: Math.max(vLo, Math.min(vHi, nextPole)),
        dvOutDvDiff: Math.max(1e-4, dStaticDvDiff * 0.05),
        nextPoleV: nextPole,
        saturated: true,
      };
    }
    return {
      vOutTarget: nextPole,
      dvOutDvDiff: (dStaticDvDiff * alpha) / (1 + alpha),
      nextPoleV: nextPole,
      saturated: Math.abs(th) > 0.995,
    };
  }

  return {
    vOutTarget: vStatic,
    dvOutDvDiff: dStaticDvDiff,
    nextPoleV: vStatic,
    saturated: Math.abs(th) > 0.995,
  };
}
