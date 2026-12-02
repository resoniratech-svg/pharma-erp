import { apiRequest } from './apiClient';

export interface DistributorStockRecord {
  id: string;
  stockistId: number;
  stockistCode: string;
  stockistName: string;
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
  isAvailableForOrdering: boolean;
  updatedAt: string;
}

interface RawDistributorStock {
  id: number;
  stockistId: number;
  productId: number;
  quantity: number;
  reorderLevel?: number;
  isAvailableForRetailer?: boolean;
  lastBatchNo?: string | null;
  lastExpiryDate?: string | null;
  updatedAt?: string;
  stockist?: {
    code?: string | null;
    name?: string | null;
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

function mapToUi(row: RawDistributorStock): DistributorStockRecord {
  const prod = row.product;
  const packType = prod?.packingType
    ? `${prod.packingType}${prod.unitsPerPack ? ` (${prod.unitsPerPack}s)` : ''}`
    : 'Pack';

  return {
    id: String(row.id),
    stockistId: Number(row.stockistId),
    stockistCode: row.stockist?.code || '',
    stockistName: row.stockist?.name || 'Distributor',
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
    isAvailableForOrdering: row.isAvailableForRetailer !== undefined ? Boolean(row.isAvailableForRetailer) : true,
    updatedAt: row.updatedAt || new Date().toISOString(),
  };
}

export const distributorStockService = {
  async loadDistributorStock(distributorCode?: string): Promise<DistributorStockRecord[]> {
    const query = distributorCode ? `?distributorCode=${encodeURIComponent(distributorCode)}` : '';
    const response = await apiRequest<{ success: boolean; data: RawDistributorStock[] }>(
      `/distributor-stock${query}`
    );
    if (response?.success && Array.isArray(response.data)) {
      return response.data.map(mapToUi);
    }
    return [];
  },

  async toggleRetailAvailability(
    id: string | number,
    isAvailableForRetailer: boolean
  ): Promise<DistributorStockRecord> {
    const response = await apiRequest<{ success: boolean; data: RawDistributorStock }>(
      `/distributor-stock/${id}/availability`,
      {
        method: 'PATCH',
        bodyData: { isAvailableForRetailer },
      }
    );
    if (!response?.success || !response.data) {
      throw new Error('Failed to update retail availability');
    }
    return mapToUi(response.data);
  },
};
