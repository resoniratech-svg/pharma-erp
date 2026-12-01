import { jsPDF } from 'jspdf';
import { warehouseService, type WarehouseRecord } from '../../services/warehouseService';
import { apiRequest } from '../../services/apiClient';
import { orderService } from '../../services/orderService';
import { billingService } from '../../services/billingService';

export interface ResolvedWarehouseInfo {
  label: string;
  address: string;
  gstNumber: string;
  phone: string;
}

export interface ResolvedPartyInfo {
  address: string;
  gstNumber: string;
  phone: string;
}

export const formatDocumentDate = (dateString?: string): string => {
  if (!dateString) return 'N/A';
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateString)) return dateString;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    const [y, m, d] = dateString.split('-');
    return `${d}-${m}-${y}`;
  }
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
};

export const formatCurrencyRs = (val?: number): string => {
  const num = Number(val) || 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const loadWarehousesSafe = async (): Promise<WarehouseRecord[]> => {
  const cached = warehouseService.getAll();
  if (cached.length > 0) return cached;
  return warehouseService.loadWarehouses().catch(() => []);
};

export const resolveWarehouseDetails = (
  whList: WarehouseRecord[],
  idOrName?: string,
  fallbackCode?: string,
  fallbackName?: string
): ResolvedWarehouseInfo => {
  const target = (idOrName || '').trim().toLowerCase();
  const nameTarget = (fallbackName || '').trim().toLowerCase();
  const matched = whList.find(
    w =>
      (target && (String(w.id).toLowerCase() === target || (w.name || '').trim().toLowerCase() === target)) ||
      (nameTarget && (w.name || '').trim().toLowerCase() === nameTarget)
  );

  if (!matched) {
    const label = [fallbackCode, fallbackName || idOrName].filter(Boolean).join(' - ') || 'N/A';
    return { label, address: 'N/A', gstNumber: 'N/A', phone: 'N/A' };
  }

  const label = [matched.code, matched.name].filter(Boolean).join(' - ') || 'N/A';
  const address = [matched.address, matched.city, matched.state, matched.pinCode].filter(Boolean).join(', ') || 'N/A';
  const gstNumber = matched.gstNumber || 'N/A';
  const phone = matched.phone && matched.phone !== 'N/A' ? matched.phone : 'N/A';
  return { label, address, gstNumber, phone };
};

export const resolvePartyDetails = async (
  partyName: string,
  whList: WarehouseRecord[],
  referenceNumber?: string
): Promise<ResolvedPartyInfo> => {
  let address = '';
  let gstNumber = '';
  let phone = '';
  const key = (partyName || '').trim().toLowerCase();

  if (!key) {
    return { address: 'N/A', gstNumber: 'N/A', phone: 'N/A' };
  }

  // Check warehouses first (e.g. inter-warehouse outward)
  const whMatch = whList.find(w => (w.name || '').trim().toLowerCase() === key);
  if (whMatch) {
    address = [whMatch.address, whMatch.city, whMatch.state, whMatch.pinCode].filter(Boolean).join(', ');
    gstNumber = whMatch.gstNumber || '';
    phone = whMatch.phone && whMatch.phone !== 'N/A' ? whMatch.phone : '';
  }

  // Check linked order & local billing / custom customer caches
  if (!address && referenceNumber) {
    try {
      const matchedOrder = orderService
        .getAll()
        .find((o: any) => o.orderNo === referenceNumber || o.id === referenceNumber);
      if (matchedOrder?.deliveryLocation) {
        address = matchedOrder.deliveryLocation;
      }
    } catch (_) {}
  }

  if (!address || !gstNumber || !phone) {
    try {
      const inv = billingService
        .getInvoices()
        .find(i => (i.customerName || '').trim().toLowerCase() === key);
      if (inv) {
        if (!address && inv.customerAddress) address = inv.customerAddress;
        if (!gstNumber && inv.gstin) gstNumber = inv.gstin;
        if (!phone && inv.mobileNumber) phone = inv.mobileNumber;
      }
    } catch (_) {}

    try {
      const customCusts = JSON.parse(localStorage.getItem('pharma_custom_customers') || '[]');
      const matchedCustom = customCusts.find((c: any) => (c.name || '').trim().toLowerCase() === key);
      if (matchedCustom) {
        if (!address && matchedCustom.address) address = matchedCustom.address;
        if (!gstNumber && (matchedCustom.gstin || matchedCustom.gstNumber)) {
          gstNumber = matchedCustom.gstin || matchedCustom.gstNumber;
        }
        if (!phone && (matchedCustom.mobile || matchedCustom.mobileNumber)) {
          phone = matchedCustom.mobile || matchedCustom.mobileNumber;
        }
      }
    } catch (_) {}
  }

  // Fallback to backend party endpoints
  if (!address || !gstNumber || !phone) {
    const results = await Promise.allSettled([
      apiRequest<any>('/distributors'),
      apiRequest<any>('/retailers'),
      apiRequest<any>('/chemists'),
      apiRequest<any>('/hospitals'),
      apiRequest<any>('/users'),
    ]);

    let userMetaMap: Record<string, any> = {};
    try {
      const storedMeta = localStorage.getItem('pharma_users_extended_meta');
      if (storedMeta) userMetaMap = JSON.parse(storedMeta);
    } catch (_) {}

    for (const res of results) {
      if (res.status !== 'fulfilled') continue;
      const rows = Array.isArray(res.value)
        ? res.value
        : res.value?.success && Array.isArray(res.value.data)
          ? res.value.data
          : [];
      const match = rows.find((p: any) => (p.name || p.fullName || '').trim().toLowerCase() === key);
      if (!match) continue;

      const meta =
        (match.email && userMetaMap[match.email.toLowerCase()]) ||
        userMetaMap[String(match.id)] ||
        {};

      if (!address) {
        address =
          match.address ||
          meta.address ||
          [match.city, match.state].filter(Boolean).join(', ') ||
          '';
      }
      if (!gstNumber) {
        gstNumber =
          match.gstNumber ||
          match.gstin ||
          meta.gstNumber ||
          match.companyPan ||
          match.drugLicenseNumber ||
          match.dlNumber ||
          '';
      }
      if (!phone) {
        phone = match.mobile || match.mobileNumber || match.phone || meta.mobile || '';
      }
    }
  }

  return {
    address: address || 'N/A',
    gstNumber: gstNumber || 'N/A',
    phone: phone || 'N/A',
  };
};

export const drawSinglePageSignatures = (doc: jsPDF, contentBottomY: number) => {
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const footerTop = pageHeight - 18;
  let sigY = contentBottomY + 22;

  if (sigY > footerTop - 4) {
    doc.addPage();
    sigY = 42;
  } else {
    sigY = Math.min(Math.max(contentBottomY + 22, footerTop - 16), footerTop - 6);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.3);

  const labels = ['Prepared By', 'Checked By', 'Receiver Signature', 'Authorized Signatory'];
  const totalWidth = pageWidth - 30;
  const colGap = 8;
  const sigColWidth = (totalWidth - colGap * (labels.length - 1)) / labels.length;

  labels.forEach((label, idx) => {
    const x1 = 15 + idx * (sigColWidth + colGap);
    const x2 = x1 + sigColWidth;
    doc.line(x1, sigY - 5, x2, sigY - 5);
    doc.text(label, x1 + sigColWidth / 2, sigY, { align: 'center' });
  });
};
