import { useState, useRef } from 'react';
import { importTradesCSV } from '../api';
import { useLanguage } from '../context/LanguageContext';
import CsvImportConfig from './CsvImportConfig';

export default function CsvUploader({ accounts, onSuccess }) {
  const { t } = useLanguage();
  const [accountId, setAccountId] = useState('');
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [file, setFile] = useState(null);
  const [config, setConfig] = useState(null);
  const inputRef = useRef(null);

  const handleFile = (selectedFile) => {
    if (!selectedFile) return;
    if (!selectedFile.name.toLowerCase().endsWith('.csv')) {
      setError(t('csvInvalidFile'));
      setFile(null);
      return;
    }
    setError(null);
    setResult(null);
    setFile(selectedFile);
  };

  const handleImport = async () => {
    if (!file) {
      setError(t('csvInvalidFile'));
      return;
    }
    if (!accountId) {
      setError(t('csvSelectAccount'));
      return;
    }
    if (!config || !config.isValid) {
      setError(t('csvMappingRequired'));
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('account_id', accountId);
      formData.append('config', JSON.stringify({
        preset: config.preset,
        mapping: config.mapping,
        dateFormat: config.dateFormat,
        numberFormat: config.numberFormat,
      }));
      const data = await importTradesCSV(formData);
      setResult(data);
      onSuccess?.();
    } catch (err) {
      setError(err.response?.data?.error || t('csvImportError'));
    } finally {
      setLoading(false);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    handleFile(droppedFile);
  };

  const onDragOver = (e) => {
    e.preventDefault();
    setDragging(true);
  };

  const onDragLeave = () => {
    setDragging(false);
  };

  const onChange = (e) => {
    const selectedFile = e.target.files?.[0];
    handleFile(selectedFile);
    e.target.value = '';
  };

  return (
    <div className="glass-card p-5">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-amber-400 text-xl">☁️</span>
        <h3 className="text-lg font-semibold text-white">{t('csvImportTitle')}</h3>
      </div>
      <p className="text-dark-400 text-sm mb-4">{t('csvImportSubtitle')}</p>

      <div className="mb-4">
        <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('csvTargetAccount')}</label>
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="w-full input-cyber"
        >
          <option value="">{t('selectAccount')}</option>
          {accounts.map(acc => (
            <option key={acc.id} value={acc.id}>{acc.name}</option>
          ))}
        </select>
      </div>

      <div
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onClick={() => inputRef.current?.click()}
        className={`
          relative border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-300
          ${dragging ? 'border-amber-400 bg-amber-500/10 shadow-[0_0_20px_rgba(245,158,11,0.2)]' : 'border-dark-600 hover:border-amber-400/50 hover:bg-dark-800/30'}
        `}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv"
          onChange={onChange}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-3">
          <svg className="w-12 h-12 text-amber-400 animate-icon-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="text-white font-medium">{t('csvDragDrop')}</p>
          <p className="text-dark-400 text-sm">{t('csvOrClick')}</p>
          {file && (
            <p className="text-amber-400 text-sm font-medium">{file.name}</p>
          )}
        </div>
        {loading && (
          <div className="absolute inset-0 bg-dark-900/80 backdrop-blur-sm rounded-2xl flex items-center justify-center">
            <div className="flex items-center gap-3 text-amber-400">
              <div className="w-6 h-6 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin"></div>
              <span className="text-sm font-medium">{t('csvImporting')}</span>
            </div>
          </div>
        )}
      </div>

      {file && (
        <div className="mt-4">
          <CsvImportConfig file={file} onConfigChange={setConfig} />
          <button
            onClick={handleImport}
            disabled={loading || !config?.isValid}
            className="mt-4 w-full btn-3d btn-3d-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? t('csvImporting') : t('csvImportButton')}
          </button>
        </div>
      )}

      {result && (
        <div className="mt-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm">
          {t('csvImportSuccess').replace('{{count}}', result.imported)}
        </div>
      )}
      {error && (
        <div className="mt-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {error}
        </div>
      )}
    </div>
  );
}
