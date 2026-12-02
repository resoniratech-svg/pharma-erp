import { apiRequest } from './apiClient';

export interface RetailerStockRecord {
  id: string;
  retailerId: number;
  retailerCode: string;
  retailerName: string;
  linkedDistributorCode: string;
  linkedDistributorName: string;
  productId: number;
  productCode: string;
  productName: string;
  category: string;
  packType: string;
  batchNo: string;
  expiryDate: string;
  mrp: number;
  ptr: number;
  availableQty: number;
  reorderLevel: number;
  updatedAt: string;
}

interface RawRetailerStock {
  id: number;
  retailerId: number;
  productId: number;
  quantity: number;
  reorderLevel?: number;
  lastBatchNo?: string | null;
  lastExpiryDate?: string | null;
  updatedAt?: string;
  retailer?: {
    id?: number;
    code?: string | null;
    name?: string | null;
    stockist?: {
      code?: string | null;
      name?: string | null;
    } | null;
  } | null;
  product?: {
    id?: number;
    code?: string | null;
    name?: string | null;
    packingType?: string | null;
    unitsPerPack?: string | null;
    mrp?: number | null;
    ptr?: number | null;
    reorderLevel?: number | null;
    minStock?: number | null;
    category?: {
      name?: string | null;
    } | null;
  } | null;
}

function mapToUi(row: RawRetailerStock): RetailerStockRecord {
  const prod = row.product;
  const packType = prod?.packingType
    ? `${prod.packingType}${prod.unitsPerPack ? ` (${prod.unitsPerPack}s)` : ''}`
    : 'Pack';

  return {
    id: String(row.id),
    retailerId: Number(row.retailerId),
    retailerCode: row.retailer?.code || '',
    retailerName: row.retailer?.name || 'Retailer',
    linkedDistributorCode: row.retailer?.stockist?.code || '',
    linkedDistributorName: row.retailer?.stockist?.name || 'Linked Distributor',
    productId: Number(row.productId),
    productCode: prod?.code || `PRD-${row.productId}`,
    productName: prod?.name || 'Unknown Product',
    category: prod?.category?.name || 'General',
    packType,
    batchNo: row.lastBatchNo || '—',
    expiryDate: row.lastExpiryDate || '',
    mrp: Number(prod?.mrp || 0),
    ptr: Number(prod?.ptr || 0),
    availableQty: Math.max(0, Number(row.quantity || 0)),
    reorderLevel: Number(row.reorderLevel ?? prod?.reorderLevel ?? prod?.minStock ?? 50),
    updatedAt: row.updatedAt || new Date().toISOString(),
  };
}

export const retailerStockService = {
  async loadRetailerStock(retailerCode?: string): Promise<RetailerStockRecord[]> {
    const query = retailerCode ? `?retailerCode=${encodeURIComponent(retailerCode)}` : '';
    const response = await apiRequest<{ success: boolean; data: RawRetailerStock[] }>(
      `/retailer-stock${query}`
    );
    if (response?.success && Array.isArray(response.data)) {
      return response.data.map(mapToUi);
    }
    return [];
  },
};
