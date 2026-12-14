import { useEffect, useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

export interface AdminKeyItem {
  id: string;
  label: string;
  maskedKey: string;
  source: 'env' | 'custom';
  status: 'active' | 'exhausted' | 'invalid';
  enabled: boolean;
  usageCount: number;
  failCount: number;
  lastError?: string;
  lastUsedAt?: number;
}

interface AdminModalProps {
  isOpen: boolean;
  token: string | null;
  adminUsername: string | null;
  onAuthenticated: (token: string, username: string) => void;
  onLogout: () => void;
  onClose: () => void;
}

export function AdminModal({
  isOpen,
  token,
  adminUsername,
  onAuthenticated,
  onLogout,
  onClose,
}: AdminModalProps) {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [keys, setKeys] = useState<AdminKeyItem[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelMessage, setPanelMessage] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [addingKey, setAddingKey] = useState(false);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAuthError(null);
    setPanelError(null);
    setPanelMessage(null);

    fetch('/api/admin/status', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((data: { needsSetup?: boolean; authenticated?: boolean }) => {
        setNeedsSetup(Boolean(data.needsSetup));
        if (token && data.authenticated) {
          void fetchKeys(token);
        } else if (token && !data.authenticated) {
          onLogout();
        }
      })
      .catch(() => {
        setNeedsSetup(false);
      });
  }, [isOpen, token]);

  const fetchKeys = async (bearerToken: string) => {
    setKeysLoading(true);
    setPanelError(null);
    try {
      const res = await fetch('/api/admin/keys', {
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = (await res.json()) as { keys?: AdminKeyItem[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load API keys.');
      setKeys(data.keys || []);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Failed to load API key pool.');
    } finally {
      setKeysLoading(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;
    setAuthError(null);
    setAuthLoading(true);

    try {
      const endpoint = needsSetup ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.username) {
        throw new Error(data.error || 'Authentication failed.');
      }

      setPasswordInput('');
      setNeedsSetup(false);
      onAuthenticated(data.token, data.username);
      void fetchKeys(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || addingKey) return;
    setPanelError(null);
    setPanelMessage(null);
    setAddingKey(true);

    try {
      const res = await fetch('/api/admin/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          label: newLabel.trim(),
          apiKey: newApiKey.trim(),
        }),
      });
      const data = (await res.json()) as { keys?: AdminKeyItem[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not add API key.');

      setKeys(data.keys || []);
      setNewLabel('');
      setNewApiKey('');
      setPanelMessage('API key added to the automatic failover pool.');
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Failed to add key.');
    } finally {
      setAddingKey(false);
    }
  };

  const handleKeyAction = async (
    id: string,
    action: 'toggle' | 'reset' | 'move_up',
    enabled?: boolean
  ) => {
    if (!token) return;
    setBusyKeyId(id);
    setPanelError(null);
    setPanelMessage(null);

    try {
      const res = await fetch(`/api/admin/keys/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, enabled }),
      });
      const data = (await res.json()) as { keys?: AdminKeyItem[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Update failed.');
      setKeys(data.keys || []);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleVerifyKey = async (id: string) => {
    if (!token) return;
    setBusyKeyId(id);
    setPanelError(null);
    setPanelMessage(null);

    try {
      const res = await fetch(`/api/admin/keys/${encodeURIComponent(id)}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        keys?: AdminKeyItem[];
      };
      if (data.keys) setKeys(data.keys);
      if (data.ok) {
        setPanelMessage(data.message || 'Key verified.');
      } else {
        setPanelError(data.message || 'Key check failed.');
      }
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleDeleteKey = async (id: string) => {
    if (!token) return;
    setBusyKeyId(id);
    setPanelError(null);
    setPanelMessage(null);

    try {
      const res = await fetch(`/api/admin/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { keys?: AdminKeyItem[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not delete key.');
      setKeys(data.keys || []);
      setPanelMessage('API key removed from pool.');
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Could not delete key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  if (!isOpen) return null;

  const activeCount = keys.filter((k) => k.enabled && k.status === 'active').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin API key management"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {token ? 'Admin API Failover Console' : needsSetup ? 'Claim Admin Access' : 'Admin Sign In'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {token && (
              <button
                type="button"
                onClick={onLogout}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin panel"
              className="h-8 w-8 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {!token ? (
            needsSetup === null ? (
              <div className="py-10 flex items-center justify-center text-sm text-slate-500 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking admin status...</span>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-4 max-w-md mx-auto py-2">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {needsSetup
                    ? 'Set your initial administrator username and password to unlock the multi-key failover console. Your password is stored hashed on the server.'
                    : 'Enter your administrator username and password to manage Gemini API failover keys.'}
                </p>

                {authError && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {authError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-username"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="admin-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="Enter username"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Password
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full h-10 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{needsSetup ? 'Create Admin Account & Continue' : 'Sign In to Admin Panel'}</span>
                </button>
              </form>
            )
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span>Signed in as {adminUsername}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeCount} active {activeCount === 1 ? 'key' : 'keys'} ready
                  </span>
                </div>
                <span>Auto-switches on quota exhaustion</span>
              </div>

              {panelError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {panelError}
                </div>
              )}

              {panelMessage && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{panelMessage}</span>
                </div>
              )}

              {/* Add new API key form */}
              <form
                onSubmit={handleAddKey}
                className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50/70 dark:bg-slate-950/50 space-y-3"
              >
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Add Backup Gemini API Key</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Label (e.g. Account 2)"
                    maxLength={32}
                    className="sm:col-span-4 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="password"
                    required
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    placeholder="Paste Gemini API key..."
                    className="sm:col-span-5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={addingKey || !newApiKey.trim()}
                    className="sm:col-span-3 h-9 px-3 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {addingKey ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Add Key</span>
                  </button>
                </div>
              </form>

              {/* Key Pool List */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                {keysLoading && keys.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading key pool...</span>
                  </div>
                ) : keys.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No keys configured yet. Add an API key above to start.
                  </div>
                ) : (
                  keys.map((item, idx) => {
                    const isBusy = busyKeyId === item.id;
                    const statusLabel = !item.enabled
                      ? 'Paused'
                      : item.status === 'active'
                        ? 'Active'
                        : item.status === 'exhausted'
                          ? 'Credit Exhausted'
                          : 'Invalid Key';
                    const statusColor = !item.enabled
                      ? 'text-slate-500 dark:text-slate-400'
                      : item.status === 'active'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.status === 'exhausted'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400';

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono text-slate-400 tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {item.label}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              {item.maskedKey}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className={`font-medium ${statusColor}`}>{statusLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {item.usageCount} served
                            </span>
                            {item.failCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {item.failCount} fails
                                </span>
                              </>
                            )}
                            {item.lastError && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-600 dark:text-red-400 truncate max-w-[200px]">
                                  {item.lastError}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.source === 'custom' && idx > 0 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleKeyAction(item.id, 'move_up')}
                              title="Move priority up"
                              aria-label={`Move ${item.label} up`}
                              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleVerifyKey(item.id)}
                            className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            {isBusy ? 'Testing...' : 'Verify'}
                          </button>

                          {item.status !== 'active' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleKeyAction(item.id, 'reset')}
                              title="Reset to active"
                              className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Reset</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleKeyAction(item.id, 'toggle', !item.enabled)
                            }
                            className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            {item.enabled ? 'Pause' : 'Enable'}
                          </button>

                          {item.source === 'custom' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteKey(item.id)}
                              aria-label={`Delete ${item.label}`}
                              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
