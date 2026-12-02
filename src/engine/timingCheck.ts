import { getTimingSpec, type ClockDataConstraint } from '../data/timingSpecs.ts';
import type { CircuitNode, LogicValue, TimingViolation } from '../types/circuit.ts';

function isAsyncOverrideActive(
  group: ClockDataConstraint,
  pinStates: Record<string, LogicValue>,
): boolean {
  if (!group.asyncOverridePins) return false;
  return group.asyncOverridePins.some((ov) => pinStates[ov.pinId] === ov.activeLevel);
}

/**
 * Checks setup (t_su) violation at the exact active clock edge timestamp `clockEdgeNs`
 * against intra-tick data transition timestamps recorded on monitored data inputs.
 */
export function checkSetupViolationAtEdge(
  node: CircuitNode,
  group: ClockDataConstraint,
  clockEdgeNs: number,
  pinStates: Record<string, LogicValue>,
  lastPinChangeNs: Record<string, number>,
): TimingViolation | null {
  if (isAsyncOverrideActive(group, pinStates)) return null;
  const spec = getTimingSpec(node.type);
  const tSuNs = spec.tSuNs;
  if (tSuNs === undefined || tSuNs <= 0) return null;

  for (const dataPinId of group.dataPinIds) {
    const tData = lastPinChangeNs[`${node.id}:${dataPinId}`];
    if (tData === undefined || !Number.isFinite(tData)) continue;
    const deltaNs = clockEdgeNs - tData;
    if (deltaNs >= 0 && deltaNs < tSuNs) {
      const marginNs = deltaNs - tSuNs;
      return {
        id: `timing_su_${node.id}_${group.clockPinId}_${dataPinId}`,
        nodeId: node.id,
        nodeLabel: node.label,
        pinId: dataPinId,
        clockPinId: group.clockPinId,
        kind: 'setup',
        requiredNs: tSuNs,
        actualDeltaNs: deltaNs,
        marginNs,
        message: `SETUP VIOLATION on ${node.label}.${dataPinId}: Δ=${deltaNs}ns < t_su(${tSuNs}ns) [${marginNs}ns]`,
      };
    }
  }

  return null;
}

/**
 * Checks hold (t_h) violation when a monitored data pin transitions strictly after
 * an active clock edge (`tData > clockEdgeNs`) within `t_h`.
 */
export function checkHoldViolationOnDataChange(
  node: CircuitNode,
  group: ClockDataConstraint,
  dataPinId: string,
  dataChangeNs: number,
  clockEdgeNs: number,
  pinStates: Record<string, LogicValue>,
): TimingViolation | null {
  if (isAsyncOverrideActive(group, pinStates)) return null;
  if (!group.dataPinIds.includes(dataPinId)) return null;
  const spec = getTimingSpec(node.type);
  const tHoldNs = spec.tHoldNs;
  if (tHoldNs === undefined || tHoldNs <= 0) return null;

  const deltaNs = dataChangeNs - clockEdgeNs;
  if (deltaNs > 0 && deltaNs < tHoldNs) {
    const marginNs = deltaNs - tHoldNs;
    return {
      id: `timing_hold_${node.id}_${group.clockPinId}_${dataPinId}`,
      nodeId: node.id,
      nodeLabel: node.label,
      pinId: dataPinId,
      clockPinId: group.clockPinId,
      kind: 'hold',
      requiredNs: tHoldNs,
      actualDeltaNs: deltaNs,
      marginNs,
      message: `HOLD VIOLATION on ${node.label}.${dataPinId}: Δ=${deltaNs}ns < t_h(${tHoldNs}ns) [${marginNs}ns]`,
    };
  }

  return null;
}
