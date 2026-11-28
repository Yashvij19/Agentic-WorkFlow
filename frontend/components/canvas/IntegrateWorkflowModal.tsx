// frontend/components/canvas/IntegrateWorkflowModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, Copy, Check, Key, Code, Globe, Shield, ExternalLink, 
  Terminal, AlertCircle, Plus, RefreshCw, Lock, Ban, Trash2, Settings2
} from 'lucide-react';
import { API_URL } from '../../utils/config';

interface IntegrateWorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  workflowId: string;
  workflowName: string;
}

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  workflowId: string | null;
  isActive: boolean;
  createdAt: string;
}

export default function IntegrateWorkflowModal({
  isOpen,
  onClose,
  workflowId,
  workflowName,
}: IntegrateWorkflowModalProps) {
  const [activeTab, setActiveTab] = useState<'curl' | 'js' | 'python'>('curl');
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [isLoadingKeys, setIsLoadingKeys] = useState(false);
  const [isCreatingKey, setIsCreatingKey] = useState(false);
  const [isManagingKeys, setIsManagingKeys] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [keyScope, setKeyScope] = useState<'workflow' | 'org'>('workflow');
  const [newlyCreatedRawKey, setNewlyCreatedRawKey] = useState<string | null>(null);
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Determine base public URL
  const baseUrl = typeof window !== 'undefined' ? (API_URL || window.location.origin) : 'https://api.yourdomain.com';
  const triggerEndpoint = `${baseUrl.replace(/\/$/, '')}/api/v1/workflows/${workflowId}/trigger`;

  const copyToClipboard = (text: string, section: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(section);
    setTimeout(() => setCopiedSection(null), 2000);
  };

  const fetchApiKeys = async () => {
    setIsLoadingKeys(true);
    setErrorMsg(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/api-keys?workflowId=${workflowId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setApiKeys(data.keys || []);
        if (data.keys?.length > 0 && !selectedKey) {
          setSelectedKey(data.keys[0].keyPrefix);
        }
      }
    } catch (err: any) {
      console.error('Failed to load API keys:', err);
    } finally {
      setIsLoadingKeys(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchApiKeys();
      setNewKeyName(`${workflowName} Integration Key`);
      setNewlyCreatedRawKey(null);
    }
  }, [isOpen, workflowId]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;

    setErrorMsg(null);
    setIsCreatingKey(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/api-keys`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newKeyName.trim(),
          workflowId: keyScope === 'workflow' ? workflowId : undefined,
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create API Key');
      }

      setNewlyCreatedRawKey(data.apiKey.rawKey);
      setSelectedKey(data.apiKey.rawKey);
      fetchApiKeys();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsCreatingKey(false);
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    setErrorMsg(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/api-keys/${keyId}/revoke`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to revoke API key');
      }
      fetchApiKeys();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteKey = async (keyId: string) => {
    if (!window.confirm('Are you sure you want to permanently delete this API key?')) return;
    setErrorMsg(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/api-keys/${keyId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete API key');
      }
      fetchApiKeys();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const activeTokenPlaceholder = newlyCreatedRawKey || (selectedKey ? `${selectedKey}` : '<YOUR_API_KEY>');

  const curlSnippet = `curl -X POST "${triggerEndpoint}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${activeTokenPlaceholder}" \\
  -d '{
    "inputs": {
      "query": "Hello world"
    },
    "webhookUrl": "https://your-domain.com/api/webhook"
  }'`;

  const jsSnippet = `// Node.js (v18+) or Browser
const response = await fetch("${triggerEndpoint}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer ${activeTokenPlaceholder}",
  },
  body: JSON.stringify({
    inputs: {
      query: "Hello world"
    },
    webhookUrl: "https://your-domain.com/api/webhook" // Optional
  })
});

const data = await response.json();
console.log("Execution ID:", data.executionId);
console.log("Poll status at:", data.pollUrl);`;

  const pythonSnippet = `import requests

url = "${triggerEndpoint}"
headers = {
    "Content-Type": "application/json",
    "Authorization": "Bearer ${activeTokenPlaceholder}"
}
payload = {
    "inputs": {
        "query": "Hello world"
    },
    "webhookUrl": "https://your-domain.com/api/webhook"  # Optional
}

response = requests.post(url, json=payload, headers=headers)
print("Response:", response.json())`;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="bg-[#080D1D] border border-white/10 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                Integrate Workflow API
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  Headless
                </span>
              </h2>
              <p className="text-xs text-slate-400">Trigger &quot;{workflowName}&quot; from external apps, CRMs, or backend scripts.</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.05] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-300">

          {/* 1. Endpoint Display Box */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>Public Trigger Endpoint (POST)</span>
            </label>
            <div className="flex items-center gap-2 p-2.5 bg-black/60 border border-white/10 rounded-xl font-mono text-[11px] text-purple-300">
              <span className="px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold rounded">
                POST
              </span>
              <span className="flex-1 truncate select-all">{triggerEndpoint}</span>
              <button
                onClick={() => copyToClipboard(triggerEndpoint, 'endpoint')}
                className="px-2.5 py-1 bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 rounded-lg text-slate-200 transition flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiedSection === 'endpoint' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSection === 'endpoint' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* 2. API Key Management Bar */}
          <div className="p-4 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5 shrink-0">
                <Key className="w-3.5 h-3.5 text-purple-400" />
                <span>Authentication (API Key)</span>
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {apiKeys.length > 0 && (
                  <select
                    value={selectedKey}
                    onChange={(e) => {
                      setSelectedKey(e.target.value);
                      setNewlyCreatedRawKey(null);
                    }}
                    className="bg-black/60 border border-white/10 text-slate-200 text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-purple-500 font-mono max-w-[200px] sm:max-w-[280px] truncate"
                  >
                    {apiKeys.map((k) => (
                      <option key={k.id} value={k.keyPrefix}>
                        {k.name} ({k.keyPrefix}) {k.workflowId ? '• Scoped' : '• Global'}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => {
                    setIsManagingKeys(!isManagingKeys);
                    setIsCreatingKey(false);
                  }}
                  className={`px-2.5 py-1 border rounded-lg transition flex items-center gap-1 cursor-pointer shrink-0 ${
                    isManagingKeys 
                      ? 'bg-purple-600/30 border-purple-500 text-purple-200' 
                      : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300'
                  }`}
                  title="Manage and revoke API Keys"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>{isManagingKeys ? 'Close Manager' : 'Manage Keys'}</span>
                </button>
                <button
                  onClick={() => {
                    setIsCreatingKey(!isCreatingKey);
                    setIsManagingKeys(false);
                  }}
                  className="px-2.5 py-1 bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 rounded-lg transition flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Key</span>
                </button>
              </div>
            </div>

            {/* Inline Key Generation Form */}
            {isCreatingKey && (
              <form onSubmit={handleCreateKey} className="p-3 bg-black/40 border border-purple-500/20 rounded-lg space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-400 uppercase font-semibold">Key Name</label>
                    <input
                      type="text"
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      placeholder="e.g. Production CRM Key"
                      required
                      className="w-full mt-1 bg-black/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 uppercase font-semibold">Scope</label>
                    <select
                      value={keyScope}
                      onChange={(e) => setKeyScope(e.target.value as any)}
                      className="w-full mt-1 bg-black/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-purple-500"
                    >
                      <option value="workflow">This Workflow Only (Recommended)</option>
                      <option value="org">Entire Organization</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsCreatingKey(false)}
                    className="px-2.5 py-1 bg-white/[0.05] hover:bg-white/10 text-slate-300 rounded-lg transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-lg transition flex items-center gap-1"
                  >
                    Generate Secret Key
                  </button>
                </div>
              </form>
            )}

            {/* Key Management Drawer / List */}
            {isManagingKeys && (
              <div className="p-3 bg-black/50 border border-white/10 rounded-xl space-y-2 animate-in fade-in duration-150">
                <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between pb-1 border-b border-white/[0.06]">
                  <span>Active & Revoked API Keys</span>
                  <span className="text-[10px] text-slate-500 font-normal">{apiKeys.length} key{apiKeys.length === 1 ? '' : 's'} total</span>
                </div>
                {apiKeys.length === 0 ? (
                  <p className="text-slate-500 text-xs py-2 text-center">No API keys found. Click &quot;New Key&quot; to generate one.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {apiKeys.map((k) => (
                      <div 
                        key={k.id}
                        className={`flex items-center justify-between p-2 rounded-lg border text-xs ${
                          k.isActive 
                            ? 'bg-white/[0.02] border-white/[0.08]' 
                            : 'bg-red-950/10 border-red-500/20 opacity-70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${k.isActive ? 'bg-emerald-400' : 'bg-red-500'}`} />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-200 truncate flex items-center gap-1.5">
                              <span>{k.name}</span>
                              <span className="text-[10px] font-mono text-purple-300 bg-purple-500/10 px-1.5 py-0.2 rounded border border-purple-500/20">
                                {k.keyPrefix}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 flex items-center gap-2">
                              <span>{k.workflowId ? 'This workflow only' : 'Organization-wide'}</span>
                              <span>•</span>
                              <span>{new Date(k.createdAt).toLocaleDateString()}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          {k.isActive ? (
                            <button
                              onClick={() => handleRevokeKey(k.id)}
                              className="px-2 py-1 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 rounded text-[10px] font-semibold transition flex items-center gap-1 cursor-pointer"
                              title="Immediately deactivate this key"
                            >
                              <Ban className="w-3 h-3 text-amber-400" />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 bg-red-500/15 border border-red-500/30 text-red-400 rounded text-[10px] font-bold">
                              Revoked
                            </span>
                          )}
                          <button
                            onClick={() => handleDeleteKey(k.id)}
                            className="p-1 hover:bg-red-500/20 border border-transparent hover:border-red-500/30 text-slate-400 hover:text-red-400 rounded transition cursor-pointer"
                            title="Permanently remove key"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Newly Created Raw Key Banner */}
            {newlyCreatedRawKey && (
              <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>API Key Generated! Copy it now (will not be displayed again):</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-black/80 border border-emerald-500/30 rounded-lg font-mono text-xs text-emerald-200">
                  <span className="flex-1 truncate select-all">{newlyCreatedRawKey}</span>
                  <button
                    onClick={() => copyToClipboard(newlyCreatedRawKey, 'rawKey')}
                    className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 rounded-lg text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedSection === 'rawKey' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSection === 'rawKey' ? 'Copied!' : 'Copy Key'}</span>
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 bg-red-950/40 border border-red-500/30 rounded-lg text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* 3. Interactive Code Snippets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Code className="w-3.5 h-3.5 text-purple-400" />
                <span>Code Examples</span>
              </span>
              <div className="flex items-center gap-1 bg-black/60 p-0.5 rounded-lg border border-white/10">
                {(['curl', 'js', 'python'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      activeTab === tab
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab === 'curl' ? 'cURL' : tab === 'js' ? 'JavaScript' : 'Python'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative group bg-[#02050E] border border-white/10 rounded-xl p-4 font-mono text-[11px] text-slate-300 overflow-x-auto">
              <pre className="whitespace-pre">
                {activeTab === 'curl' && curlSnippet}
                {activeTab === 'js' && jsSnippet}
                {activeTab === 'python' && pythonSnippet}
              </pre>
              <button
                onClick={() => copyToClipboard(
                  activeTab === 'curl' ? curlSnippet : activeTab === 'js' ? jsSnippet : pythonSnippet,
                  'snippet'
                )}
                className="absolute top-3 right-3 px-2.5 py-1 bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 rounded-lg text-slate-300 text-[10px] font-sans font-semibold flex items-center gap-1 transition cursor-pointer backdrop-blur"
              >
                {copiedSection === 'snippet' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSection === 'snippet' ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>
          </div>

          {/* 4. Execution Patterns (Sync vs Async Webhook) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-1">
              <div className="font-bold text-slate-200 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-indigo-400" />
                <span>Asynchronous + Webhooks (Recommended)</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Provide a <code className="text-purple-300 bg-white/5 px-1 rounded">webhookUrl</code> in your request. When the workflow completes, our worker dispatches an HTTP POST signed with an HMAC-SHA256 signature in <code className="text-purple-300 bg-white/5 px-1 rounded">X-Workflow-Signature</code>.
              </p>
            </div>

            <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-1">
              <div className="font-bold text-slate-200 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                <span>Synchronous Execution Mode</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Append <code className="text-purple-300 bg-white/5 px-1 rounded">?sync=true</code> to your trigger URL to hold the HTTP connection open and receive the final answer directly in the response payload (up to 25s).
              </p>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-between text-slate-400">
          <div className="flex items-center gap-1 text-[11px]">
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            <span>Multi-tenant isolated • Rate limited to 60 req/min</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 font-semibold rounded-lg transition cursor-pointer text-xs"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
}
