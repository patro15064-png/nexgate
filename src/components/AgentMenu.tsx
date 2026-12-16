import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Play,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  buildCircuitContextPrompt,
  extractAndValidateAgentPlan,
  inspectCircuitDiagnostics,
} from '../agent/circuitTools';
import {
  clearStoredKey,
  getFirstConnectedProvider,
  getKeyStorageMode,
  getStoredKey,
  hasStoredKey,
  maskStoredKey,
  redactSecretFromText,
  setStoredKey,
} from '../agent/keyVault';
import {
  AGENT_SLASH_COMMANDS,
  getProviderMeta,
  parseSlashCommandInput,
  sendProviderPrompt,
  SUPPORTED_AI_PROVIDERS,
} from '../agent/providerClient';
import {
  agentKeyRateLimiter,
  DEFAULT_BURST_CAPACITY,
} from '../agent/rateLimiter';
import { useCircuitStore } from '../store/useCircuitStore';
import type { AiProviderId } from '../types/circuit';
import {
  isAirGappedMode,
  subscribeAirGappedMode,
} from '../utils/offlineGuard';

export function AgentMenu() {
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const nextInstanceIndex = useCircuitStore((s) => s.nextInstanceIndex);
  const applyAgentCircuitDiff = useCircuitStore((s) => s.applyAgentCircuitDiff);

  const messages = useCircuitStore((s) => s.agentMessages);
  const promptInput = useCircuitStore((s) => s.agentPromptInput);
  const appendAgentMessage = useCircuitStore((s) => s.appendAgentMessage);
  const updateAgentProposalState = useCircuitStore((s) => s.updateAgentProposalState);
  const setPromptInput = useCircuitStore((s) => s.setAgentPromptInput);

  const [provider, setProvider] = useState<AiProviderId>(
    () => getFirstConnectedProvider() ?? 'openai',
  );
  const [modelsByProvider, setModelsByProvider] = useState<Record<AiProviderId, string>>({
    openai: getProviderMeta('openai').defaultModel,
    anthropic: getProviderMeta('anthropic').defaultModel,
    gemini: getProviderMeta('gemini').defaultModel,
    openrouter: getProviderMeta('openrouter').defaultModel,
  });

  // Trigger re-read of sessionStorage/localStorage upon key connect/disconnect
  const [vaultVersion, setVaultVersion] = useState(0);
  const [showKeySetup, setShowKeySetup] = useState(false);

  // BYOK Key Input State (cleared immediately after connect)
  const [draftApiKey, setDraftApiKey] = useState('');
  const [showRawKey, setShowRawKey] = useState(false);
  const [persistLocalOptIn, setPersistLocalOptIn] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  // Agent Execution State (messages & promptInput persisted in store across layout switches)
  const [busy, setBusy] = useState(false);
  const [airGapped, setAirGapped] = useState(() => isAirGappedMode());
  const abortRef = useRef<AbortController | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeAirGappedMode(() => setAirGapped(isAirGappedMode()));
  }, []);

  const isKeyConnected = useMemo(
    () => {
      void vaultVersion;
      return hasStoredKey(provider);
    },
    [provider, vaultVersion],
  );

  const storageMode = useMemo(() => {
    void vaultVersion;
    return getKeyStorageMode(provider);
  }, [provider, vaultVersion]);

  const maskedPreview = useMemo(() => {
    void vaultVersion;
    return maskStoredKey(provider);
  }, [provider, vaultVersion]);

  const rateRemaining = useMemo(() => {
    void vaultVersion;
    void messages.length;
    const key = getStoredKey(provider);
    if (!key) return DEFAULT_BURST_CAPACITY;
    return agentKeyRateLimiter.peekRemaining(key);
  }, [provider, vaultVersion, messages.length]);

  const diagnostics = useMemo(
    () => inspectCircuitDiagnostics(nodes, wires, requirePower),
    [nodes, wires, requirePower],
  );

  const matchingSlashSuggestions = useMemo(() => {
    const trimmed = promptInput.trimStart();
    if (!trimmed.startsWith('/')) return [];
    const token = trimmed.split(/\s+/)[0].toLowerCase();
    // Hide autocomplete once user already typed a full command + space
    if (
      trimmed.includes(' ') &&
      AGENT_SLASH_COMMANDS.some((c) => c.command === token)
    ) {
      return [];
    }
    return AGENT_SLASH_COMMANDS.filter((c) => c.command.startsWith(token));
  }, [promptInput]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [messages.length, busy]);

  const handleConnectKey = () => {
    setKeyError(null);
    try {
      setStoredKey(provider, draftApiKey, persistLocalOptIn ? 'local' : 'session');
      setDraftApiKey('');
      setShowRawKey(false);
      setShowKeySetup(false);
      setVaultVersion((v) => v + 1);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Unable to save key.');
    }
  };

  const handleDisconnectKey = () => {
    abortRef.current?.abort();
    clearStoredKey(provider);
    setDraftApiKey('');
    setShowRawKey(false);
    setKeyError(null);
    setShowKeySetup(true);
    setVaultVersion((v) => v + 1);
  };

  const handleCancelRequest = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  };

  const handleSelectSlashCommand = (template: string) => {
    setPromptInput(template);
  };

  const handleSubmitPrompt = async () => {
    const apiKey = getStoredKey(provider);
    if (!apiKey) {
      setShowKeySetup(true);
      setKeyError('Connect an API key before invoking the AI agent.');
      return;
    }

    const raw = promptInput.trim();
    if (!raw || busy) return;

    const { command, promptBody } = parseSlashCommandInput(raw);
    const userEntryId = `msg_${Date.now().toString(36)}_u`;

    appendAgentMessage({
      id: userEntryId,
      role: 'user',
      createdAt: new Date().toLocaleTimeString(),
      command,
      text: raw,
    });
    setPromptInput('');
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const contextPayload = buildCircuitContextPrompt(
        nodes,
        wires,
        requirePower,
        simulationStatus,
        command,
        promptBody,
      );

      const rawResponse = await sendProviderPrompt({
        provider,
        model: modelsByProvider[provider],
        apiKey,
        contextPayload,
        signal: controller.signal,
      });

      const compiled = extractAndValidateAgentPlan(
        rawResponse,
        nodes,
        wires,
        nextInstanceIndex,
      );

      if (!compiled.ok) {
        appendAgentMessage({
          id: `msg_${Date.now().toString(36)}_e`,
          role: 'error',
          createdAt: new Date().toLocaleTimeString(),
          command,
          text: redactSecretFromText(compiled.error, apiKey),
        });
      } else {
        appendAgentMessage({
          id: `msg_${Date.now().toString(36)}_a`,
          role: 'assistant',
          createdAt: new Date().toLocaleTimeString(),
          command,
          text: compiled.plan.explanation,
          plan: compiled.plan,
          proposalState: compiled.plan.hasMutations ? 'pending' : undefined,
        });
      }
    } catch (err) {
      const safeMsg = redactSecretFromText(
        err instanceof Error ? err.message : 'Agent request failed.',
        apiKey,
      );
      appendAgentMessage({
        id: `msg_${Date.now().toString(36)}_err`,
        role: 'error',
        createdAt: new Date().toLocaleTimeString(),
        command,
        text: safeMsg,
      });
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleApplyPlan = (entryId: string) => {
    const entry = messages.find((m) => m.id === entryId);
    if (!entry?.plan || entry.proposalState !== 'pending') return;

    applyAgentCircuitDiff(entry.plan.nextNodes, entry.plan.nextWires);
    updateAgentProposalState(entryId, 'applied');
  };

  const handleRejectPlan = (entryId: string) => {
    updateAgentProposalState(entryId, 'rejected');
  };

  const gateActive = !isKeyConnected || showKeySetup;

  return (
    <div
      aria-label="OpenCode BYOK AI Circuit Agent"
      className="flex-1 flex flex-col min-h-0 overflow-hidden bg-surface-container"
    >
      {/* Top OpenCode-style Status Header */}
      <div className="px-2.5 py-2 border-b border-outline bg-surface flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-accent shrink-0" />
          {isKeyConnected ? (
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-surface-elevated border border-primary rounded-sm text-accent uppercase truncate">
              {getProviderMeta(provider).label} • {maskedPreview} ({storageMode === 'local' ? 'LOCAL' : 'SESSION'})
            </span>
          ) : (
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm text-amber-400 uppercase truncate">
              LOCKED — BYOK REQUIRED
            </span>
          )}
        </div>

        {isKeyConnected && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowKeySetup((prev) => !prev)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm font-mono text-[9px] text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
              title="Key Settings"
            >
              <KeyRound className="w-2.5 h-2.5" />
              <span>{showKeySetup ? 'CHAT' : 'KEY SETTINGS'}</span>
            </button>
            <button
              type="button"
              onClick={handleDisconnectKey}
              title="Disconnect & Wipe API Key Immediately"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm font-mono text-[9px] text-amber-400 hover:border-amber-400 transition-colors"
            >
              <Trash2 className="w-2.5 h-2.5" />
              <span>DISCONNECT KEY</span>
            </button>
          </div>
        )}
      </div>

      {/* Diagnostic Telemetry Strip */}
      <div className="px-2.5 py-1 border-b border-outline bg-surface-container flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 text-on-surface-variant whitespace-nowrap">
          <span>
            {diagnostics.nodeCount} nodes • {diagnostics.wireCount} wires
          </span>
          <span className="text-outline-strong">|</span>
          <span className="truncate max-w-[100px]">{modelsByProvider[provider]}</span>
          {isKeyConnected && (
            <>
              <span className="text-outline-strong">|</span>
              <span title="Client-side token-bucket burst remaining (100/min, burst 20)">
                BURST {rateRemaining}/{DEFAULT_BURST_CAPACITY}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          {diagnostics.oscillationDetected && (
            <span className="text-amber-400 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> OSC
            </span>
          )}
          {diagnostics.unpoweredIcLabels.length > 0 && (
            <span className="text-amber-400">
              {diagnostics.unpoweredIcLabels.length} UNPOWERED
            </span>
          )}
          {diagnostics.floatingInputs.length > 0 ? (
            <span className="text-on-surface-variant">
              {diagnostics.floatingInputs.length} FLOAT
            </span>
          ) : (
            <span className="text-accent">TERMINATED</span>
          )}
        </div>
      </div>

      {/* Main Content: Either BYOK Key Gate OR Interactive OpenCode Chat Session */}
      {gateActive ? (
        <div className="flex-1 p-3 flex flex-col gap-3 overflow-y-auto">
          <div className="p-2.5 bg-surface border border-outline rounded-sm flex items-start gap-2">
            <Lock className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-body-sm font-semibold text-on-surface">
                Connect Your Own AI Provider Key (BYOK)
              </h2>
              <p className="text-[12px] text-on-surface-variant mt-0.5 leading-snug">
                AI schematic synthesis, debugging, and optimization unlock strictly with your own API key. Requests run directly over HTTPS and edits wait for your Apply confirmation.
              </p>
            </div>
          </div>

          {/* Provider Selection */}
          <div>
            <label className="block font-mono text-[10px] text-on-surface-variant uppercase mb-1.5">
              1. Select AI Provider
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {SUPPORTED_AI_PROVIDERS.map((p) => {
                const selected = provider === p.id;
                const pHasKey = (() => {
                  void vaultVersion;
                  return hasStoredKey(p.id);
                })();
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setProvider(p.id);
                      setKeyError(null);
                    }}
                    className={`p-2 text-left border rounded-sm transition-colors ${
                      selected
                        ? 'bg-surface-elevated border-primary text-on-surface'
                        : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-semibold">{p.label}</span>
                      {pHasKey && (
                        <span className="font-mono text-[9px] text-accent border border-primary px-1 rounded-sm">
                          SET
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[9px] text-on-surface-variant truncate mt-0.5">
                      {p.endpointHint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model + Masked Key Fields */}
          <div className="flex flex-col gap-2.5">
            <div>
              <label
                htmlFor="agent-model-input"
                className="block font-mono text-[10px] text-on-surface-variant uppercase mb-1"
              >
                2. Model ID
              </label>
              <input
                id="agent-model-input"
                type="text"
                value={modelsByProvider[provider]}
                onChange={(e) =>
                  setModelsByProvider((prev) => ({
                    ...prev,
                    [provider]: e.target.value,
                  }))
                }
                spellCheck={false}
                className="w-full px-2 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label
                htmlFor="agent-key-input"
                className="block font-mono text-[10px] text-on-surface-variant uppercase mb-1"
              >
                3. {getProviderMeta(provider).label} API Key
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="agent-key-input"
                  type={showRawKey ? 'text' : 'password'}
                  value={draftApiKey}
                  onChange={(e) => setDraftApiKey(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConnectKey();
                    }
                  }}
                  placeholder={
                    isKeyConnected
                      ? `Connected (${maskedPreview}) — paste new key`
                      : 'Paste secret API key...'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 min-w-0 px-2 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowRawKey((v) => !v)}
                  title={showRawKey ? 'Mask Key' : 'Reveal Key Temporarily'}
                  className="px-2 py-1.5 bg-surface border border-outline rounded-sm text-on-surface-variant hover:text-on-surface shrink-0"
                >
                  {showRawKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Ephemeral Session vs Opt-In LocalStorage */}
          <label className="flex items-start gap-2 p-2 bg-surface border border-outline rounded-sm cursor-pointer">
            <input
              type="checkbox"
              checked={persistLocalOptIn}
              onChange={(e) => setPersistLocalOptIn(e.target.checked)}
              className="mt-0.5 accent-[#A78BFA]"
            />
            <span className="text-[11px] text-on-surface-variant leading-snug">
              <strong className="text-on-surface font-medium">
                Remember key in localStorage (opt-in)
              </strong>{' '}
              — Unchecked by default: key stays in{' '}
              <code className="font-mono text-accent">sessionStorage</code> and clears on tab close.
            </span>
          </label>

          {keyError && (
            <div className="px-2 py-1.5 bg-surface border border-amber-500 rounded-sm font-mono text-[11px] text-amber-400">
              {keyError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {isKeyConnected ? (
              <button
                type="button"
                onClick={() => setShowKeySetup(false)}
                className="px-2.5 py-1.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
              >
                BACK TO CHAT
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 font-mono text-[9px] text-on-surface-variant">
                <ShieldCheck className="w-3 h-3 text-accent shrink-0" />
                <span>ZERO PROXY • ZOD GUARD</span>
              </span>
            )}

            <button
              type="button"
              onClick={handleConnectKey}
              className="px-3 py-1.5 bg-primary-strong border border-primary rounded-sm font-mono text-[11px] text-on-surface font-semibold hover:bg-primary hover:text-on-primary transition-colors"
            >
              CONNECT KEY
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Scrollable Multi-Turn OpenCode Chat Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 flex flex-col gap-2 bg-surface">
            {messages.length === 0 ? (
              <div className="p-2.5 border border-outline bg-surface-container rounded-sm">
                <div className="font-mono text-[10px] text-accent uppercase mb-1">
                  READY — SELECT A SLASH COMMAND OR DESCRIBE A CIRCUIT
                </div>
                <p className="text-[12px] text-on-surface-variant mb-2 leading-snug">
                  Proposed analog/semiconductor parts, gates, 74xx ICs, SPICE parameters, and wires pass strict Zod validation and appear in an inline Diff Preview before mutating your schematic.
                </p>
                <div className="flex flex-col gap-1.5">
                  {AGENT_SLASH_COMMANDS.map((item) => (
                    <button
                      key={item.command}
                      type="button"
                      onClick={() => handleSelectSlashCommand(item.template)}
                      className="p-2 text-left bg-surface border border-outline rounded-sm hover:border-primary hover:bg-surface-elevated transition-colors"
                    >
                      <div className="font-mono text-[11px] text-accent font-semibold">
                        {item.command}
                      </div>
                      <div className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                        {item.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((entry) => {
                if (entry.role === 'user') {
                  return (
                    <div
                      key={entry.id}
                      className="self-end max-w-[92%] px-2.5 py-2 bg-surface-elevated border border-outline-strong rounded-sm"
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-mono text-[9px] text-accent uppercase">
                          YOU {entry.command ? `• ${entry.command}` : ''}
                        </span>
                        <span className="font-mono text-[9px] text-on-surface-variant tabular-nums">
                          {entry.createdAt}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-on-surface whitespace-pre-wrap break-words">
                        {entry.text}
                      </p>
                    </div>
                  );
                }

                if (entry.role === 'error') {
                  return (
                    <div
                      key={entry.id}
                      className="px-2.5 py-2 bg-surface-container border border-amber-500 rounded-sm"
                    >
                      <div className="font-mono text-[9px] text-amber-400 uppercase mb-0.5">
                        AGENT REJECTED / REQUEST ERROR
                      </div>
                      <p className="font-mono text-[11px] text-amber-300 whitespace-pre-wrap break-words">
                        {entry.text}
                      </p>
                    </div>
                  );
                }

                const plan = entry.plan;
                return (
                  <div
                    key={entry.id}
                    className="px-2.5 py-2 bg-surface-container border border-outline rounded-sm flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] text-accent uppercase truncate">
                        AGENT {entry.command ? `• ${entry.command}` : ''}
                      </span>
                      <span className="font-mono text-[9px] text-on-surface-variant tabular-nums shrink-0">
                        {entry.createdAt}
                      </span>
                    </div>

                    {plan?.summary && (
                      <div className="font-mono text-[10px] text-on-surface font-semibold">
                        {plan.summary}
                      </div>
                    )}

                    <p className="text-[12px] text-on-surface-variant whitespace-pre-wrap break-words leading-snug">
                      {entry.text}
                    </p>

                    {plan && plan.hasMutations && (
                      <div className="p-2 bg-surface border border-outline-strong rounded-sm flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-outline pb-1">
                          <span className="font-mono text-[9px] text-accent uppercase font-semibold">
                            PLAN DIFF PREVIEW
                          </span>
                          <div className="flex flex-wrap items-center gap-1 font-mono text-[9px] tabular-nums">
                            {plan.diff.clearedExisting && (
                              <span className="px-1 py-0.5 border border-amber-500 text-amber-400 rounded-sm">
                                CLEAR
                              </span>
                            )}
                            {plan.diff.addedNodes.length > 0 && (
                              <span className="px-1 py-0.5 border border-primary text-accent rounded-sm">
                                +{plan.diff.addedNodes.length}N
                              </span>
                            )}
                            {plan.diff.addedWires.length > 0 && (
                              <span className="px-1 py-0.5 border border-primary text-accent rounded-sm">
                                +{plan.diff.addedWires.length}W
                              </span>
                            )}
                            {plan.diff.removedNodes.length > 0 && (
                              <span className="px-1 py-0.5 border border-amber-500 text-amber-400 rounded-sm">
                                -{plan.diff.removedNodes.length}N
                              </span>
                            )}
                            {plan.diff.removedWires.length > 0 && (
                              <span className="px-1 py-0.5 border border-amber-500 text-amber-400 rounded-sm">
                                -{plan.diff.removedWires.length}W
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="max-h-28 overflow-y-auto font-mono text-[10px] flex flex-col gap-0.5 tabular-nums">
                          {plan.diff.addedNodes.map((n) => (
                            <div key={n.id} className="text-accent">
                              + {n.type} {n.label} @ ({n.x},{n.y})
                            </div>
                          ))}
                          {plan.diff.removedNodes.map((n) => (
                            <div key={`rm_${n.id}`} className="text-amber-400">
                              - {n.type} {n.label}
                            </div>
                          ))}
                          {plan.diff.addedWires.map((w) => {
                            const src = plan.nextNodes.find((n) => n.id === w.fromNodeId);
                            const dst = plan.nextNodes.find((n) => n.id === w.toNodeId);
                            return (
                              <div key={w.id} className="text-on-surface">
                                + {src?.label ?? w.fromNodeId}.{w.fromPinId} -&gt;{' '}
                                {dst?.label ?? w.toNodeId}.{w.toPinId}
                              </div>
                            );
                          })}
                          {plan.diff.updatedSwitches.map((sw) => (
                            <div key={`sw_${sw.nodeId}`} className="text-sky-400">
                              ~ {sw.label} = {sw.value}
                            </div>
                          ))}
                        </div>

                        <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-outline">
                          {entry.proposalState === 'pending' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRejectPlan(entry.id)}
                                className="px-2 py-1 bg-surface-container border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface hover:border-amber-400 transition-colors"
                              >
                                REJECT
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplyPlan(entry.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary-strong border border-primary rounded-sm font-mono text-[10px] text-on-surface font-semibold hover:bg-primary hover:text-on-primary transition-colors"
                              >
                                <Check className="w-3 h-3" />
                                <span>APPLY DIFF</span>
                              </button>
                            </>
                          ) : (
                            <span
                              className={`font-mono text-[9px] uppercase px-1.5 py-0.5 border rounded-sm ${
                                entry.proposalState === 'applied'
                                  ? 'border-primary text-accent'
                                  : 'border-outline text-on-surface-variant'
                              }`}
                            >
                              {entry.proposalState === 'applied'
                                ? 'APPLIED (CTRL+Z TO UNDO)'
                                : 'REJECTED'}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Slash Command Chips + Multi-Line Prompt Composer */}
          <div className="p-2 border-t border-outline bg-surface-container relative shrink-0">
            {matchingSlashSuggestions.length > 0 && (
              <div className="absolute left-2 right-2 bottom-full mb-1 bg-surface border border-primary rounded-sm p-1 flex flex-col gap-0.5 z-10">
                {matchingSlashSuggestions.map((cmd) => (
                  <button
                    key={cmd.command}
                    type="button"
                    onClick={() => handleSelectSlashCommand(cmd.template)}
                    className="flex items-center justify-between gap-2 px-2 py-1 text-left hover:bg-surface-elevated rounded-sm"
                  >
                    <span className="font-mono text-[11px] text-accent font-semibold">
                      {cmd.command}
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-variant truncate">
                      {cmd.description}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1 mb-1.5">
              {AGENT_SLASH_COMMANDS.map((cmd) => (
                <button
                  key={cmd.command}
                  type="button"
                  onClick={() => handleSelectSlashCommand(cmd.template)}
                  className="px-1.5 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-accent hover:border-primary transition-colors"
                >
                  {cmd.command}
                </button>
              ))}
            </div>

            {airGapped && (
              <div className="mb-1.5 px-2 py-1 border border-amber-500 bg-surface rounded-sm font-mono text-[10px] text-amber-400">
                AIR-GAPPED LOCK ACTIVE — Outbound AI requests are blocked locally.
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <textarea
                rows={2}
                value={promptInput}
                disabled={airGapped}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab' && matchingSlashSuggestions.length > 0) {
                    e.preventDefault();
                    handleSelectSlashCommand(matchingSlashSuggestions[0].template);
                    return;
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitPrompt();
                  }
                }}
                placeholder={
                  airGapped
                    ? 'Air-Gapped Lock active — unlock in toolbar to send remote prompts'
                    : 'Type /build, /debug, /explain, /optimize or describe your circuit...'
                }
                className="w-full px-2 py-1.5 bg-surface border border-outline rounded-sm font-mono text-[11px] text-on-surface placeholder:text-on-surface-variant resize-none disabled:opacity-50 focus:outline-none focus:border-primary"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9px] text-on-surface-variant">
                  Enter: send • Shift+Enter: newline
                </span>
                {busy ? (
                  <button
                    type="button"
                    onClick={handleCancelRequest}
                    className="px-2.5 py-1 bg-surface border border-amber-500 rounded-sm font-mono text-[10px] text-amber-400 hover:bg-surface-elevated inline-flex items-center gap-1 shrink-0"
                  >
                    <Square className="w-2.5 h-2.5" />
                    <span>ABORT</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSubmitPrompt()}
                    disabled={airGapped || !promptInput.trim()}
                    className="px-3 py-1 bg-primary-strong border border-primary rounded-sm font-mono text-[10px] text-on-surface font-semibold hover:bg-primary hover:text-on-primary disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <Play className="w-2.5 h-2.5" />
                    <span>SEND</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
