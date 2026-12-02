export interface PriceableOrderItem {
  quantity?: number;
  rate?: number;
  ptr?: number;
  unitPrice?: number;
  amount?: number;
  scheme?: string;
}

export interface OrderPricingSummary {
  grossAmount: number;
  schemeDiscount: number;
  afterDiscount: number;
  gstAmount: number;
  netAmount: number;
}

/**
 * Shared order pricing helper (12% GST) so Retailer Orders, Distributor
 * Retailer Orders, Outbound Dispatch, Invoices, and Payments always agree.
 */
export function calculateOrderPricing(items: PriceableOrderItem[] = []): OrderPricingSummary {
  const grossAmount = items.reduce((sum, i) => {
    const qty = Number(i.quantity || 0);
    const rate = Number(i.rate ?? i.ptr ?? i.unitPrice ?? 0);
    const line = i.amount !== undefined && i.amount !== null ? Number(i.amount) : qty * rate;
    return sum + line;
  }, 0);

  const schemeDiscount = items.reduce((sum, i) => {
    if (i.scheme !== '5% Off') return sum;
    const qty = Number(i.quantity || 0);
    const rate = Number(i.rate ?? i.ptr ?? i.unitPrice ?? 0);
    const line = i.amount !== undefined && i.amount !== null ? Number(i.amount) : qty * rate;
    return sum + line * 0.05;
  }, 0);

  const afterDiscount = Math.max(0, grossAmount - schemeDiscount);
  const gstAmount = Math.round(afterDiscount * 0.12 * 100) / 100;
  const netAmount = Math.round((afterDiscount + gstAmount) * 100) / 100;

  return {
    grossAmount: Math.round(grossAmount * 100) / 100,
    schemeDiscount: Math.round(schemeDiscount * 100) / 100,
    afterDiscount: Math.round(afterDiscount * 100) / 100,
    gstAmount,
    netAmount,
  };
}

/**
 * Resolves the GST-inclusive total from DB `orderItems` even when an older
 * order row stored `totalAmount` before GST was added.
 */
export function resolveGstInclusiveOrderTotal(
  items: PriceableOrderItem[] = [],
  storedTotalAmount?: number | string | null
): number {
  const pricing = calculateOrderPricing(items);
  if (items.length > 0 && pricing.grossAmount > 0) {
    return pricing.netAmount;
  }
  return Math.round(Number(storedTotalAmount || 0) * 100) / 100;
}
