export type PaymentStatus = 'Pending' | 'Completed' | 'Partially Paid' | 'Failed' | 'Refunded';

export interface Payment {
  id: string;
  invoiceId?: string | number;
  invoiceNo: string;
  orderId?: string | number;
  orderNo?: string;
  receiptNo?: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  transactionRef: string;
  status: PaymentStatus;
  notes?: string;
  retailerId?: string;
  retailerCode?: string;
  retailerName?: string;
}

const STORAGE_KEY = 'pharma_erp_payments';

export const paymentService = {
  getAll: async (): Promise<Payment[]> => {
    try {
      const { apiRequest } = await import('./apiClient');
      const response = await apiRequest<{ success: boolean; data: any[] }>('/payment-collections');
      if (response && response.success && Array.isArray(response.data)) {
        const mapped = response.data.map(p => ({
          id: String(p.id),
          invoiceId: p.invoiceId,
          invoiceNo: p.invoice?.invoiceNumber || p.invoiceNo || p.orderNumber || p.retailerOrder?.orderNumber || 'N/A',
          orderId: p.retailerOrderId,
          orderNo: p.orderNumber || p.retailerOrder?.orderNumber || '',
          receiptNo: p.receiptNumber || p.transactionRef || `RCP-${p.id}`,
          amount: Number(p.amount),
          paymentDate: p.paymentDate ? p.paymentDate.split('T')[0] : new Date().toISOString().split('T')[0],
          paymentMethod: p.paymentMode || p.paymentMethod || 'UPI',
          transactionRef: p.transactionRef || p.referenceNumber || p.receiptNumber || 'N/A',
          status:
            String(p.status || '').toUpperCase() === 'PARTIALLY_PAID'
              ? 'Partially Paid'
              : String(p.status || '').toUpperCase() === 'COMPLETED' || String(p.status || '').toUpperCase() === 'PAID'
                ? 'Completed'
                : (p.status || 'Completed'),
          notes: p.remarks || p.notes || '',
          retailerId: String(p.retailerId || ''),
          retailerCode: p.retailer?.code || '',
          retailerName: p.retailer?.name || ''
        }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped));
        return mapped as Payment[];
      }
    } catch (e) {
      console.warn("Failed to fetch payments from API, using fallback", e);
    }
    
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch (e) {
        console.error("Error parsing payments from storage", e);
      }
    }
    
    // Seed some mock payments if empty
    const mockPayments: Payment[] = [
      {
        id: 'pay-1',
        invoiceNo: 'SAL-INV-2023-001',
        amount: 5600,
        paymentDate: '2023-10-10',
        paymentMethod: 'UPI',
        transactionRef: 'TXN123456789',
        status: 'Completed',
        notes: 'Invoice SAL-INV-2023-001 fully paid.',
        retailerCode: 'RET-001',
        retailerName: 'City Pharmacy'
      },
      {
        id: 'pay-2',
        invoiceNo: 'SAL-INV-2023-002',
        amount: 3000,
        paymentDate: '2023-10-20',
        paymentMethod: 'Bank Transfer',
        transactionRef: 'TXN987654321',
        status: 'Completed',
        notes: 'Partial payment.',
        retailerCode: 'RET-002',
        retailerName: 'Wellness Medicos'
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mockPayments));
    return mockPayments;
  },

  saveAll: (payments: Payment[]) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payments));
  },

  create: async (payment: Omit<Payment, 'id'>): Promise<Payment> => {
    const newPayment: Payment = {
      ...payment,
      id: `pay-${Date.now()}`
    };
    
    try {
      const { apiRequest } = await import('./apiClient');
      const numericInvId = payment.invoiceId && !isNaN(Number(payment.invoiceId)) ? Number(payment.invoiceId) : undefined;
      const numericOrderId = payment.orderId && !isNaN(Number(payment.orderId)) ? Number(payment.orderId) : undefined;
      const response = await apiRequest<{ success: boolean; data: any }>('/payment-collections', {
        method: 'POST',
        bodyData: {
          invoiceId: numericInvId,
          invoiceNo: payment.invoiceNo && payment.invoiceNo !== 'N/A' ? payment.invoiceNo : undefined,
          retailerOrderId: numericOrderId,
          orderNumber: payment.orderNo || undefined,
          retailerId: payment.retailerId && !isNaN(Number(payment.retailerId)) ? Number(payment.retailerId) : undefined,
          amount: payment.amount,
          paymentDate: payment.paymentDate ? new Date(payment.paymentDate).toISOString() : new Date().toISOString(),
          paymentMode: payment.paymentMethod,
          referenceNumber: payment.transactionRef,
          remarks: payment.notes,
          status: payment.status
        }
      });
      if (response && response.success && response.data) {
        newPayment.id = String(response.data.id);
        newPayment.receiptNo = response.data.receiptNumber || newPayment.transactionRef;
      }
    } catch (e) {
      console.warn("Failed to create payment on API", e);
    }

    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const payments = stored ? JSON.parse(stored) : [];
      payments.unshift(newPayment);
      paymentService.saveAll(payments);
    } catch (e) {}

    return newPayment;
  },

  createStrict: async (payment: Omit<Payment, 'id'>): Promise<Payment> => {
    const { apiRequest } = await import('./apiClient');
    const numericInvId = payment.invoiceId && !isNaN(Number(payment.invoiceId)) ? Number(payment.invoiceId) : undefined;
    const numericOrderId = payment.orderId && !isNaN(Number(payment.orderId)) ? Number(payment.orderId) : undefined;
    const response = await apiRequest<{ success: boolean; data: any; message?: string }>('/payment-collections', {
      method: 'POST',
      bodyData: {
        invoiceId: numericInvId,
        invoiceNo: payment.invoiceNo && payment.invoiceNo !== 'N/A' ? payment.invoiceNo : undefined,
        retailerOrderId: numericOrderId,
        orderNumber: payment.orderNo || undefined,
        retailerId: payment.retailerId && !isNaN(Number(payment.retailerId)) ? Number(payment.retailerId) : undefined,
        amount: payment.amount,
        paymentDate: payment.paymentDate ? new Date(payment.paymentDate).toISOString() : new Date().toISOString(),
        paymentMode: payment.paymentMethod,
        referenceNumber: payment.transactionRef,
        remarks: payment.notes,
        status: payment.status
      }
    });
    if (!response?.success || !response.data) {
      throw new Error(response?.message || 'Payment submission failed.');
    }
    const created: Payment = {
      ...payment,
      id: String(response.data.id),
      receiptNo: response.data.receiptNumber || payment.transactionRef,
    };
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const payments = stored ? JSON.parse(stored) : [];
      payments.unshift(created);
      paymentService.saveAll(payments);
    } catch {}
    return created;
  }
};
