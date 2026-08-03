import { useState, useEffect, useRef, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import { analyzeJournal, getJournal, getAIStatus } from '../api';

const EMOTION_COLORS = {
  focused: 'emerald', calm: 'emerald', neutral: 'amber',
  frustrated: 'orange', revenge: 'red', greedy: 'purple', fearful: 'blue',
};

function GuardrailImpactBadge({ impact }) {
  if (!impact?.multiplierChanged) return null;
  const pct = (impact.newMultiplier * 100).toFixed(0);
  const isReduced = impact.newMultiplier < 1.0;
  return (
    <div className={`mt-3 p-3 rounded-lg border animate-slide-up ${
      isReduced
        ? 'bg-red-500/10 border-red-500/30'
        : 'bg-emerald-500/10 border-emerald-500/20'
    }`}>
      <div className="flex items-start gap-2">
        <span className="text-sm">{isReduced ? '⚠️' : '✅'}</span>
        <div className="flex-1">
          <p className={`text-xs font-bold ${isReduced ? 'text-red-400' : 'text-emerald-400'}`}>
            Guardrail Updated
          </p>
          <p className="text-[10px] text-dark-300 mt-0.5">{impact.reason}</p>
          <div className="flex items-center gap-3 mt-2">
            <div className="flex items-center gap-1 text-[10px] text-dark-400">
              <span>Size:</span>
              <span className="font-mono font-bold text-white">{pct}%</span>
            </div>
            {impact.autoLocked && (
              <span className="text-[10px] font-bold text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">
                🔒 AUTO-LOCKED
              </span>
            )}
          </div>
          {isReduced && (
            <NavLink to="/guardrail"
              className="inline-block mt-2 text-[10px] font-bold text-purple-400 hover:text-purple-300 transition-colors">
              View Guardrail →
            </NavLink>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Journal() {
  const [text, setText] = useState('');
  const [entries, setEntries] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState(null);
  const recognitionRef = useRef(null);

  const loadEntries = useCallback(() => {
    getJournal().then(setEntries).catch(() => {});
  }, []);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  // Initialize Web Speech API
  const startListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition not available in this browser. Use Chrome/Electron.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map(r => r[0].transcript)
        .join('');
      setText(transcript);
    };

    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognition.start();
    setListening(true);
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  const handleAnalyze = async () => {
    if (!text.trim()) return;
    setAnalyzing(true);
    try {
      const res = await analyzeJournal({ text });
      setResult(res);
      loadEntries();
      // If guardrail was impacted, notify Layout to refresh the AI badge
      if (res.guardrailImpact?.multiplierChanged) {
        getAIStatus().then(s => {
          window.dispatchEvent(new CustomEvent('ai-status-updated', { detail: s }));
        }).catch(() => {});
      }
    } catch { }
    setAnalyzing(false);
  };

  const handleClear = () => {
    setText('');
    setResult(null);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white tracking-tight">
          🎙️ Quick & Voice Journal
        </h1>
      </div>

      {/* Voice + Text Input */}
      <div className="oled-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <span className="text-blue-400">🎤</span> Record or Type
          </h2>
          <div className="flex gap-2">
            {!listening ? (
              <button onClick={startListening}
                className="btn-3d btn-3d-primary btn-3d-sm text-xs flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                Record
              </button>
            ) : (
              <button onClick={stopListening}
                className="btn-3d btn-3d-sm text-xs bg-red-500/20 border-red-500/30 text-red-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-400" />
                Stop
              </button>
            )}
          </div>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Describe your trade, emotions, and mindset... or click Record to speak."
          rows={4}
          className="w-full input-cyber resize-none text-sm"
        />
        <div className="flex gap-2 mt-3">
          <button onClick={handleAnalyze} disabled={analyzing || !text.trim()}
            className="btn-3d btn-3d-primary btn-3d-sm text-xs disabled:opacity-50">
            {analyzing ? 'Analyzing...' : '🤖 Analyze Emotions'}
          </button>
          <button onClick={handleClear}
            className="btn-3d btn-3d-secondary btn-3d-sm text-xs">
            Clear
          </button>
        </div>

        {/* Analysis Result */}
        {result && (
          <div className="mt-4 p-4 rounded-lg bg-dark-800/50 border border-dark-700/50 animate-slide-up">
            <div className="flex items-center gap-3 mb-3">
              <span className="text-2xl">{result.emotion?.emoji}</span>
              <div>
                <p className={`text-sm font-bold text-${EMOTION_COLORS[result.emotionKey] || 'amber'}-400`}>
                  {result.emotion?.label}
                </p>
                <p className="text-[10px] text-dark-400">
                  Confidence: {result.sentiment?.confidence || 0}%
                </p>
              </div>
            </div>
            {result.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {result.tags.map((tag, i) => (
                  <span key={i} className="text-[10px] font-mono bg-dark-900/80 px-2 py-0.5 rounded border border-dark-600/50 text-dark-300">
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {/* Emotion → Guardrail Impact */}
            <GuardrailImpactBadge impact={result.guardrailImpact} />
          </div>
        )}
      </div>

      {/* Journal History */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-purple-400">📖</span> Journal History
        </h2>
        {entries.length === 0 ? (
          <p className="text-dark-400 text-xs text-center py-6">
            No journal entries yet. Record or type your first entry above.
          </p>
        ) : (
          <div className="space-y-2">
            {entries.slice(0, 20).map((entry) => (
              <div key={entry.id} className="bg-dark-800/50 rounded-lg p-3 border border-dark-700/50">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-white">
                      {new Date(entry.created_at).toLocaleDateString()} {new Date(entry.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {entry.emotion_tag && (
                      <span className={`text-[10px] font-bold uppercase text-${EMOTION_COLORS[entry.emotion_tag] || 'amber'}-400`}>
                        {entry.emotion_tag}
                      </span>
                    )}
                  </div>
                  {entry.profit_loss != null && (
                    <span className={`font-mono text-xs font-bold ${entry.profit_loss >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      ${entry.profit_loss.toFixed(2)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-dark-300 line-clamp-2">{entry.quick_notes || entry.audio_transcript}</p>
                {entry.tags?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {entry.tags.map((tag, i) => (
                      <span key={i} className="text-[9px] font-mono bg-dark-900/80 px-1.5 py-0.5 rounded text-dark-400">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
