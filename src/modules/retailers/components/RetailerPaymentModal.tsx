import { useState, useEffect } from 'react';
import { CreditCard, CheckCircle2, X } from 'lucide-react';
import { paymentService } from '../../../services/paymentService';
import { ActionButton } from './shared';

export interface PaymentTarget {
  orderId?: string | number;
  orderNo?: string;
  invoiceId?: string | number;
  invoiceNo?: string;
  retailerId?: string | number;
  retailerCode?: string;
  retailerName?: string;
  distributorName?: string;
  recipientLabel?: string;
  totalAmount: number;
  paidAmount?: number;
}

interface RetailerPaymentModalProps {
  open: boolean;
  target: PaymentTarget | null;
  onClose: () => void;
  onSuccess: () => void;
}

const formatCurrency = (amount: number) =>
  `₹ ${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function RetailerPaymentModal({
  open,
  target,
  onClose,
  onSuccess,
}: RetailerPaymentModalProps) {
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [amount, setAmount] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const balanceDue = target
    ? Math.max(0, Math.round((Number(target.totalAmount || 0) - Number(target.paidAmount || 0)) * 100) / 100)
    : 0;

  useEffect(() => {
    if (open && target) {
      const due = Math.max(
        0,
        Math.round((Number(target.totalAmount || 0) - Number(target.paidAmount || 0)) * 100) / 100
      );
      setAmount(due > 0 ? String(due) : String(target.totalAmount || 0));
      setPaymentMethod('UPI');
      setTransactionRef(`TXN-${Date.now().toString().slice(-8)}`);
      setNotes(
        target.orderNo
          ? `Payment for Order ${target.orderNo}`
          : `Payment for Invoice ${target.invoiceNo || ''}`
      );
      setError('');
    }
  }, [open, target]);

  if (!open || !target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Please enter a valid payment amount greater than zero.');
      return;
    }
    if (!transactionRef.trim()) {
      setError('Please enter a transaction reference / UTR.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await paymentService.createStrict({
        orderId: target.orderId,
        orderNo: target.orderNo,
        invoiceId: target.invoiceId,
        invoiceNo: target.invoiceNo || target.orderNo || 'N/A',
        amount: numericAmount,
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethod,
        transactionRef: transactionRef.trim(),
        status: numericAmount >= balanceDue - 0.5 ? 'Completed' : 'Partially Paid',
        notes: notes.trim(),
        retailerId: target.retailerId ? String(target.retailerId) : undefined,
        retailerCode: target.retailerCode,
        retailerName: target.retailerName,
      });

      window.dispatchEvent(new Event('retailerOrdersUpdated'));
      window.dispatchEvent(new Event('invoicesUpdated'));
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Complete Payment</h3>
              <p className="text-xs text-slate-500">
                {target.orderNo ? `Order: ${target.orderNo}` : `Invoice: ${target.invoiceNo}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 mb-4 space-y-1.5 text-sm">
          {target.distributorName && (
            <div className="flex justify-between">
              <span className="text-slate-500">{target.recipientLabel || 'Distributor'}</span>
              <span className="font-medium text-slate-800">{target.distributorName}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-500">Total Amount (Inc. GST)</span>
            <span className="font-semibold text-slate-900">{formatCurrency(target.totalAmount)}</span>
          </div>
          {Number(target.paidAmount || 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">Already Paid</span>
              <span className="font-medium text-emerald-600">
                {formatCurrency(Number(target.paidAmount || 0))}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-slate-200">
            <span className="font-semibold text-slate-700">Balance Due</span>
            <span className="font-bold text-emerald-700">{formatCurrency(balanceDue)}</span>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode *</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-500"
            >
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer (NEFT / RTGS / IMPS)</option>
              <option value="Card">Credit / Debit Card</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Payable Amount (₹) *</label>
            <input
              type="number"
              step="0.01"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Transaction Reference / UTR *
            </label>
            <input
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <ActionButton type="button" variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </ActionButton>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Processing...' : `Pay ${formatCurrency(Number(amount || 0))}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
