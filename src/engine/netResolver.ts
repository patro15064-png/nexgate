import type { ErcViolation, LogicValue } from '../types/circuit.ts';

export interface DriverSample {
  nodeId: string;
  pinId: string;
  value: LogicValue;
  weak: boolean;
}

export interface NetResolutionResult {
  value: LogicValue;
  hasContention: boolean;
  strongZeroDrivers: string[];
  strongOneDrivers: string[];
}

/**
 * Full IEEE-1164 4-state (0 / 1 / Z / X) driver strength resolution table.
 * Simultaneous strong 1 and strong 0 drivers resolve to 'X' and flag an ERC short-circuit.
 */
export function resolveNetDrivers(drivers: DriverSample[]): NetResolutionResult {
  let strongX = false;
  let weak0 = false;
  let weak1 = false;
  const strongZeroDrivers: string[] = [];
  const strongOneDrivers: string[] = [];

  for (const d of drivers) {
    if (d.value === 'Z') continue;

    if (d.weak) {
      if (d.value === 0) weak0 = true;
      else if (d.value === 1) weak1 = true;
      continue;
    }

    if (d.value === 0) strongZeroDrivers.push(`${d.nodeId}:${d.pinId}`);
    else if (d.value === 1) strongOneDrivers.push(`${d.nodeId}:${d.pinId}`);
    else if (d.value === 'X') strongX = true;
  }

  const hasContention = strongZeroDrivers.length > 0 && strongOneDrivers.length > 0;
  if (strongX || hasContention) {
    return {
      value: 'X',
      hasContention,
      strongZeroDrivers,
      strongOneDrivers,
    };
  }
  if (strongOneDrivers.length > 0) {
    return {
      value: 1,
      hasContention: false,
      strongZeroDrivers,
      strongOneDrivers,
    };
  }
  if (strongZeroDrivers.length > 0) {
    return {
      value: 0,
      hasContention: false,
      strongZeroDrivers,
      strongOneDrivers,
    };
  }

  if (weak0 && weak1) {
    return {
      value: 'X',
      hasContention: false,
      strongZeroDrivers,
      strongOneDrivers,
    };
  }
  if (weak1) {
    return {
      value: 1,
      hasContention: false,
      strongZeroDrivers,
      strongOneDrivers,
    };
  }
  if (weak0) {
    return {
      value: 0,
      hasContention: false,
      strongZeroDrivers,
      strongOneDrivers,
    };
  }

  return {
    value: 'Z',
    hasContention: false,
    strongZeroDrivers,
    strongOneDrivers,
  };
}

export function buildBusContentionViolation(
  netIndex: number,
  resolution: NetResolutionResult,
  wireIds: string[],
  labelMap: Map<string, string>,
): ErcViolation | null {
  if (!resolution.hasContention) return null;

  const oneNodeIds = resolution.strongOneDrivers.map((k) => k.split(':')[0]);
  const zeroNodeIds = resolution.strongZeroDrivers.map((k) => k.split(':')[0]);
  const nodeIds = Array.from(new Set([...oneNodeIds, ...zeroNodeIds]));

  const oneNames = resolution.strongOneDrivers
    .map((k) => {
      const [nId, pId] = k.split(':');
      return `${labelMap.get(nId) ?? nId}.${pId}`;
    })
    .join(', ');
  const zeroNames = resolution.strongZeroDrivers
    .map((k) => {
      const [nId, pId] = k.split(':');
      return `${labelMap.get(nId) ?? nId}.${pId}`;
    })
    .join(', ');

  return {
    id: `erc_net_${netIndex}`,
    netIndex,
    kind: 'bus_contention',
    nodeIds,
    wireIds,
    message: `Bus Contention (1+0 -> X): [${oneNames}] (HIGH) vs [${zeroNames}] (LOW)`,
  };
}
