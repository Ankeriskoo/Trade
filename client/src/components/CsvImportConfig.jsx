import { useState, useEffect, useMemo } from 'react';
import Papa from 'papaparse';
import { useLanguage } from '../context/LanguageContext';

const PRESETS = {
  tradingview_orders: {
    labelKey: 'csvPresetTradingViewOrders',
    mapping: {
      symbol: 'Symbol',
      type: 'Side',
      entryPrice: 'Price',
      exitPrice: 'Close Price',
      quantity: 'Volume',
      entryDate: 'Time',
      exitDate: 'Close Time',
      profitLoss: 'Profit',
    },
    dateFormat: 'ISO',
    numberFormat: 'US',
  },
  tradingview_strategy: {
    labelKey: 'csvPresetTradingViewStrategy',
    mapping: {
      symbol: 'Symbol',
      type: 'Type',
      entryPrice: 'Entry Price',
      exitPrice: 'Exit Price',
      quantity: 'Contracts',
      entryDate: 'Date',
      exitDate: 'Exit Date',
      profitLoss: 'Profit',
    },
    dateFormat: 'ISO',
    numberFormat: 'US',
  },
  mt4_history: {
    labelKey: 'csvPresetMT4History',
    mapping: {
      symbol: 'Item',
      type: 'Type',
      entryPrice: 'Price',
      exitPrice: '',
      quantity: 'Size',
      entryDate: 'Time',
      exitDate: 'Close Time',
      profitLoss: 'Profit',
    },
    dateFormat: 'YYYY.MM.DD HH:mm:ss',
    numberFormat: 'US',
  },
  mt5_detailed: {
    labelKey: 'csvPresetMT5Detailed',
    mapping: {
      symbol: 'Symbol',
      type: 'Type',
      entryPrice: 'Price',
      exitPrice: '',
      quantity: 'Volume',
      entryDate: 'Time',
      exitDate: 'Close Time',
      profitLoss: 'Profit',
    },
    dateFormat: 'YYYY.MM.DD HH:mm:ss',
    numberFormat: 'US',
  },
  custom: {
    labelKey: 'csvPresetCustom',
    mapping: {
      symbol: '',
      type: '',
      entryPrice: '',
      exitPrice: '',
      quantity: '',
      entryDate: '',
      exitDate: '',
      profitLoss: '',
    },
    dateFormat: 'auto',
    numberFormat: 'US',
  },
};

const FIELD_KEYS = [
  { key: 'symbol', labelKey: 'csvFieldSymbol', required: true },
  { key: 'type', labelKey: 'csvFieldType', required: false },
  { key: 'entryPrice', labelKey: 'csvFieldEntryPrice', required: true },
  { key: 'exitPrice', labelKey: 'csvFieldExitPrice', required: false },
  { key: 'quantity', labelKey: 'csvFieldQuantity', required: true },
  { key: 'entryDate', labelKey: 'csvFieldEntryDate', required: false },
  { key: 'exitDate', labelKey: 'csvFieldExitDate', required: false },
  { key: 'profitLoss', labelKey: 'csvFieldProfitLoss', required: false },
];

export default function CsvImportConfig({ file, onConfigChange }) {
  const { t } = useLanguage();
  const [preset, setPreset] = useState('tradingview_orders');
  const [mapping, setMapping] = useState(PRESETS.tradingview_orders.mapping);
  const [dateFormat, setDateFormat] = useState(PRESETS.tradingview_orders.dateFormat);
  const [numberFormat, setNumberFormat] = useState(PRESETS.tradingview_orders.numberFormat);
  const [headers, setHeaders] = useState([]);
  const [preview, setPreview] = useState([]);
  const [parsed, setParsed] = useState(null);
  const [parseError, setParseError] = useState(null);

  useEffect(() => {
    if (!file) {
      setHeaders([]);
      setPreview([]);
      setParsed(null);
      setParseError(null);
      return;
    }

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      preview: 5,
      complete: (results) => {
        setHeaders(results.meta.fields || []);
        setPreview(results.data || []);
        setParsed(results);
        setParseError(null);
      },
      error: (err) => {
        setHeaders([]);
        setPreview([]);
        setParsed(null);
        setParseError(err.message || 'Failed to parse CSV');
      },
    });
  }, [file]);

  const isValid = Boolean(mapping.symbol && mapping.entryPrice && mapping.quantity);

  useEffect(() => {
    onConfigChange?.({
      preset,
      mapping,
      dateFormat,
      numberFormat,
      headers,
      preview,
      parsed,
      isValid,
    });
  }, [preset, mapping, dateFormat, numberFormat, headers, preview, parsed, isValid, onConfigChange]);

  const handlePresetChange = (e) => {
    const key = e.target.value;
    setPreset(key);
    const p = PRESETS[key];
    setMapping(p.mapping);
    setDateFormat(p.dateFormat);
    setNumberFormat(p.numberFormat);
  };

  const handleMappingChange = (field, value) => {
    setMapping(prev => ({ ...prev, [field]: value }));
  };

  const previewHeaders = useMemo(() => {
    if (!preview.length) return [];
    return Object.keys(preview[0]);
  }, [preview]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('csvFormatPreset')}</label>
        <select value={preset} onChange={handlePresetChange} className="w-full input-cyber">
          {Object.entries(PRESETS).map(([key, p]) => (
            <option key={key} value={key}>{t(p.labelKey)}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('csvDateFormat')}</label>
          <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} className="w-full input-cyber">
            <option value="auto">{t('csvDateAuto')}</option>
            <option value="ISO">ISO / Auto</option>
            <option value="YYYY.MM.DD HH:mm:ss">YYYY.MM.DD HH:mm:ss (MT)</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            <option value="DD.MM.YYYY">DD.MM.YYYY</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('csvNumberFormat')}</label>
          <select value={numberFormat} onChange={(e) => setNumberFormat(e.target.value)} className="w-full input-cyber">
            <option value="US">1,000.50 (US)</option>
            <option value="EU">1.000,50 (EU)</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('csvColumnMapping')}</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {FIELD_KEYS.map(field => (
            <div key={field.key}>
              <label className="block text-xs text-dark-400 mb-1">
                {t(field.labelKey)}
                {field.required && <span className="text-red-400 ml-1">*</span>}
              </label>
              <select
                value={mapping[field.key] || ''}
                onChange={(e) => handleMappingChange(field.key, e.target.value)}
                className="w-full input-cyber text-sm"
              >
                <option value="">{t('csvNotMapped')}</option>
                {headers.map(h => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {parseError && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {parseError}
        </div>
      )}

      {!isValid && !parseError && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {t('csvMappingRequired')}
        </div>
      )}

      {preview.length > 0 && (
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('csvPreview')}</label>
          <div className="overflow-x-auto rounded-xl border border-dark-700/50">
            <table className="w-full text-sm text-left">
              <thead className="bg-dark-800/50 text-dark-400">
                <tr>
                  {previewHeaders.map(h => (
                    <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-700/50">
                {preview.map((row, idx) => (
                  <tr key={idx} className="hover:bg-dark-800/30">
                    {previewHeaders.map(h => (
                      <td key={h} className="px-3 py-2 text-dark-300 whitespace-nowrap">{row[h]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
