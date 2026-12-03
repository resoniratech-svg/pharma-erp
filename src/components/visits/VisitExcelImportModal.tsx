import React, { useState, useRef } from 'react';
import { Upload, Download, AlertCircle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { Modal } from '../ui/Modal';
import {
  downloadVisitTemplate,
  parseVisitExcelFile,
  type VisitImportType,
} from '../../utils/visitExcelUtils';

interface VisitExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: VisitImportType;
  includeMrColumn?: boolean;
  onImport: (rows: any[]) => Promise<void>;
}

export function VisitExcelImportModal({
  isOpen,
  onClose,
  type,
  includeMrColumn = false,
  onImport,
}: VisitExcelImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [validRows, setValidRows] = useState<any[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const resetState = () => {
    setFileName('');
    setValidRows([]);
    setErrors([]);
    setSubmitError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setSubmitError('');
    const result = await parseVisitExcelFile(file, type, includeMrColumn);
    setValidRows(result.validRows);
    setErrors(result.errors);
  };

  const handleConfirmImport = async () => {
    if (validRows.length === 0 || importing) return;
    setImporting(true);
    setSubmitError('');
    try {
      await onImport(validRows);
      resetState();
      onClose();
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to import visit records.');
    } finally {
      setImporting(false);
    }
  };

  const title =
    type === 'doctor'
      ? 'Import Doctor Visits from Excel'
      : type === 'stockist'
        ? 'Import Stockist Visits from Excel'
        : type === 'chemist'
          ? 'Import Chemist Visits from Excel'
          : 'Import Chemist & Stockist Visits from Excel';

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      className="max-w-3xl"
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={validRows.length === 0 || importing}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#163c78] hover:bg-[#0c1f3d] disabled:opacity-50 rounded-lg flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            {importing ? 'Importing...' : `Import ${validRows.length} Row(s)`}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div>
            <p className="font-semibold text-slate-800">Step 1: Download Sample Template</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Use the matching columns so your Excel rows map cleanly into the database.
            </p>
          </div>
          <button
            type="button"
            onClick={() => downloadVisitTemplate(type, includeMrColumn)}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#163c78] bg-white border border-[#163c78]/30 rounded-lg hover:bg-blue-50 shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Template (.xlsx)
          </button>
        </div>

        <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 hover:border-[#163c78]/40 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Step 2: Select Excel / CSV File</p>
                <p className="text-xs text-slate-500">
                  {fileName || 'Supports .xlsx, .xls, and .csv files'}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#163c78] hover:bg-[#0c1f3d] rounded-lg cursor-pointer shrink-0">
              <Upload className="w-4 h-4" />
              Choose File
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {submitError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {errors.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1 max-h-32 overflow-y-auto">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4" />
              Validation Notes ({errors.length})
            </p>
            {errors.map((err, i) => (
              <div key={i}>{err}</div>
            ))}
          </div>
        )}

        {validRows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              {validRows.length} valid row(s) ready to save (previewing first {Math.min(validRows.length, 8)}):
            </div>
            <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-60">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    {includeMrColumn && <th className="px-3 py-2">MR</th>}
                    {type === 'chemist_stockist' && <th className="px-3 py-2">Category</th>}
                    <th className="px-3 py-2">
                      {type === 'doctor' ? 'Doctor Name' : type === 'stockist' ? 'Stockist Name' : 'Chemist Name'}
                    </th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Products</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {validRows.slice(0, 8).map((row, idx) => (
                    <tr key={idx}>
                      {includeMrColumn && (
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {row.mrCode || row.mrName || '-'}
                        </td>
                      )}
                      {type === 'chemist_stockist' && (
                        <td className="px-3 py-2">{row.visitCategory}</td>
                      )}
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {type === 'doctor' ? row.doctorName : type === 'stockist' ? row.stockistName : row.partyName}
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {row.visitDate} {row.visitTime}
                      </td>
                      <td className="px-3 py-2 text-slate-600 max-w-[180px] truncate">
                        {row.productsDiscussed || '—'}
                      </td>
                      <td className="px-3 py-2">{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
