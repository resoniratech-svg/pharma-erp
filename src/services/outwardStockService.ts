import { apiRequest } from './apiClient';

export interface OutwardStockRecord {
  id?: string;
  dispatchNo: string;
  date: string;
  client: string;
  warehouseId: number;
  referenceNumber?: string;
  itemsCount: number;
  totalQuantity: number;
  totalValue: number;
  status: string;
  remarks?: string;
  transporter?: string;
  lrNumber?: string;
  vehicleNumber?: string;
  driverName?: string;
  driverMobile?: string;
  transportCharges?: number;
  expectedDeliveryDate?: string;
  warehouseCode?: string;
  warehouseName?: string;
  items: Array<{
    productId: number;
    batchId: number;
    quantity: number;
    rate: number;
  }>;
}

export const outwardStockService = {
  async getAll(): Promise<OutwardStockRecord[]> {
    try {
      const response = await apiRequest<any>('/outward-stock');
      let data = response;
      if (response && response.success && response.data) {
        data = response.data;
      }
      if (Array.isArray(data)) {
        return data.map(item => ({
          ...item,
          warehouseCode: item.warehouse ? item.warehouse.code : "",
          warehouseName: item.warehouse ? item.warehouse.name : "",
        }));
      }
      return [];
    } catch (e) {
      console.error("Failed to load outward stock:", e);
      return [];
    }
  },

  async add(record: OutwardStockRecord): Promise<OutwardStockRecord | null> {
    try {
      const response = await apiRequest<any>('/outward-stock', {
        method: 'POST',
        bodyData: record,
      });
      if (response && response.id) {
        return {
          ...response,
          warehouseCode: response.warehouse ? response.warehouse.code : record.warehouseCode || "",
          warehouseName: response.warehouse ? response.warehouse.name : record.warehouseName || "",
        };
      }
      if (response && response.success && response.data) {
        const item = response.data;
        return {
          ...item,
          warehouseCode: item.warehouse ? item.warehouse.code : record.warehouseCode || "",
          warehouseName: item.warehouse ? item.warehouse.name : record.warehouseName || "",
        };
      }
      return null;
    } catch (e) {
      console.error("Failed to save outward stock:", e);
      return null;
    }
  }
};