import { apiRequest } from './apiClient';
import { calculateOrderPricing, resolveGstInclusiveOrderTotal } from '../utils/orderPricing';

const STORAGE_KEY = 'pharma_erp_orders';

const MOCK_ORDER_NUMS = ['ORD-2026-1001', 'ORD-2026-1002', 'ORD-2026-1003', 'ORD-2026-1004'];
const initialOrdersSeed: any[] = [];

export const orderService = {
  getAll: () => {
    const data = localStorage.getItem(STORAGE_KEY);
    if (data) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return parsed.filter((o: any) => !MOCK_ORDER_NUMS.includes(o?.orderNo));
        }
      } catch (e) {}
    }
    return [];
  },

  async loadOrders(): Promise<any[]> {
    let apiOrders: any[] = [];
    let apiLoaded = false;
    try {
      const response = await apiRequest<{ success: boolean; data: any[] }>('/retailer-orders');
      if (response && response.success && Array.isArray(response.data)) {
        apiLoaded = true;
        const existingData = localStorage.getItem(STORAGE_KEY);
        const existingOrders = existingData ? JSON.parse(existingData) : [];
        
        apiOrders = response.data.map((o: any) => {
          const stringId = String(o.id);
          const localExisting = existingOrders.find((ex: any) => ex.id === stringId || ex.id === o.orderNumber);
          const mappedItems = (o.orderItems || o.items || []).map((i: any) => ({
            productId: i.productId,
            productCode: i.product?.code || i.productCode || `PRD-${i.productId}`,
            productName: i.product?.name || i.productName || 'Unknown Product',
            packType: i.product?.packType || i.packType || '-',
            ptr: Number(i.rate || i.ptr || 0),
            quantity: Number(i.quantity || 0),
            amount: Number(i.amount || 0),
            scheme: i.scheme || 'No Scheme'
          }));
          const rawStatusUpper = String(o.status || 'PENDING').trim().toUpperCase();
          const mappedStatus =
            rawStatusUpper === 'DRAFT' ? 'Draft' :
            rawStatusUpper === 'PENDING' ? 'Pending' :
            rawStatusUpper === 'APPROVED' ? 'Approved' :
            rawStatusUpper === 'REJECTED' ? 'Rejected' :
            rawStatusUpper === 'ON_HOLD' ? 'On Hold' :
            rawStatusUpper === 'PARTIALLY_PAID' ? 'Partially Paid' :
            rawStatusUpper === 'PROCESSING' ? 'Processing' :
            rawStatusUpper === 'PARTIALLY_FULFILLED' ? 'Partially Fulfilled' :
            rawStatusUpper === 'DISPATCHED' ? 'Dispatched' :
            rawStatusUpper === 'INVOICE GENERATED' || rawStatusUpper === 'INVOICED' ? 'Invoice Generated' :
            rawStatusUpper === 'FULFILLED' || rawStatusUpper === 'DELIVERED' || rawStatusUpper === 'COMPLETED' ? 'Fulfilled' :
            rawStatusUpper === 'CANCELLED' ? 'Cancelled' :
            (o.status || 'Pending');

          const payUpper = String(o.paymentStatus || '').trim().toUpperCase();
          const mappedPaymentStatus =
            payUpper === 'PAID' || payUpper === 'COMPLETED'
              ? 'Paid'
              : payUpper === 'PARTIALLY_PAID' || payUpper === 'PARTIAL'
                ? 'Partially Paid'
                : 'Unpaid';

          return {
            id: stringId,
            orderNo: o.orderNumber || o.orderNo || `ORD-${o.id}`,
            stockistId: o.stockistId || o.stockist?.id,
            distributor: o.stockist?.name || o.retailer?.name || localExisting?.distributorName || o.distributorName || 'Distributor',
            distributorName: o.stockist?.name || o.retailer?.name || localExisting?.distributorName || o.distributorName || 'Distributor',
            distributorCode: o.stockist?.code || o.retailer?.code || localExisting?.distributorCode || o.distributorCode || '',
            distributorAddress: o.stockist?.address || '',
            distributorMobile: o.stockist?.mobile || '',
            retailerCode: o.retailer?.code || localExisting?.retailerCode || '',
            paymentType: o.paymentMode || localExisting?.paymentType,
            paymentStatus: mappedPaymentStatus,
            paidAmount: Number(o.paidAmount ?? localExisting?.paidAmount ?? 0),
            amountPaid: Number(o.paidAmount ?? localExisting?.amountPaid ?? 0),
            paymentRef: o.paymentRef || '',
            paidAt: o.paidAt || null,
            date: o.createdAt ? new Date(o.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
            expectedDeliveryDate: o.expectedDeliveryDate || localExisting?.expectedDeliveryDate || new Date().toISOString().split('T')[0],
            deliveryLocation: o.deliveryAddress || localExisting?.deliveryLocation || '',
            remarks: o.remarks || localExisting?.remarks || '',
            totalAmount: resolveGstInclusiveOrderTotal(mappedItems, o.totalAmount),
            isDistributorOrder: Boolean(o.stockistId && !o.retailerId && !o.chemistId && !o.hospitalId),
            status: mappedStatus,
            items: mappedItems
          };
        });
      }
    } catch (e) {
      console.error('Failed to load orders from backend:', e);
    }

    const token = localStorage.getItem('authToken');
    const isBackendAuth = Boolean(token && !token.startsWith('local_token_'));

    if (apiLoaded) {
      apiOrders.sort((a: any, b: any) => {
        const idA = parseInt(String(a.id).replace(/\D/g, '') || '0', 10);
        const idB = parseInt(String(b.id).replace(/\D/g, '') || '0', 10);
        return idB - idA;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(apiOrders));
      return apiOrders;
    }

    const localStored = localStorage.getItem(STORAGE_KEY);
    const localOrders: any[] = localStored ? JSON.parse(localStored) : [];
    const finalOrders = localOrders.filter((o: any) => !MOCK_ORDER_NUMS.includes(o?.orderNo));
    if (finalOrders.length === 0 && initialOrdersSeed.length === 0) {
      return [];
    }
    finalOrders.sort((a: any, b: any) => {
      const idA = parseInt(String(a.id).replace(/\D/g, '') || '0', 10);
      const idB = parseInt(String(b.id).replace(/\D/g, '') || '0', 10);
      return idB - idA;
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(finalOrders));
    return finalOrders;
  },

  getById: (id: string) => {
    return orderService.getAll().find((o: any) => o.id === id);
  },

  getByDistributor: (distributor: string) => {
    return orderService.getAll().filter((o: any) => 
      o.distributorName === distributor || 
      o.distributor === distributor || 
      o.distributorCode === distributor
    );
  },

  getByStatus: (status: string) => {
    return orderService.getAll().filter((o: any) => o.status === status);
  },

  async createOrder(order: any): Promise<any> {
    const orders = orderService.getAll();
    const existingIndex = orders.findIndex((o: any) => o.orderNo === order.orderNo || o.id === order.id);
    if (existingIndex !== -1) {
      orders[existingIndex] = order;
    } else {
      orders.unshift(order);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));

    const token = localStorage.getItem('authToken') || '';
    const isLocalDemo = !token || token.startsWith('local_token_');

    try {
      const formattedItems = (order.items || []).map((i: any) => ({
        productId: i.productId ? Number(i.productId) : undefined,
        productCode: i.productCode,
        productName: i.productName,
        quantity: Number(i.quantity || 1),
        rate: Number(i.ptr || i.rate || 100),
        amount: Number(i.amount || (i.quantity || 1) * (i.ptr || i.rate || 100))
      }));

      const pricing = calculateOrderPricing(order.items || []);

      const response = await apiRequest<{ success: boolean; data: any }>('/retailer-orders', {
        method: 'POST',
        bodyData: {
          orderNumber: order.orderNo,
          totalAmount: pricing.netAmount,
          status: order.status === 'Draft' ? 'DRAFT' : 'PENDING',
          expectedDeliveryDate: order.expectedDeliveryDate,
          deliveryAddress: order.deliveryLocation || order.deliveryAddress,
          remarks: order.remarks,
          orderItems: formattedItems
        }
      });

      if (response && response.success && response.data) {
        order.id = String(response.data.id);
        if (response.data.orderNumber) {
          order.orderNo = response.data.orderNumber;
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
      } else if (!isLocalDemo) {
        throw new Error('Failed to create order');
      }
    } catch (e) {
      if (!isLocalDemo) {
        const rolledBack = orderService.getAll().filter((o: any) => o.id !== order.id && o.orderNo !== order.orderNo);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rolledBack));
        throw e;
      }
      console.warn("Backend order creation warning:", e);
    }

    return order;
  },

  updateOrder: (id: string, updatedOrder: any) => {
    const orders = orderService.getAll();
    const index = orders.findIndex((o: any) => o.id === id || o.orderNo === id);
    if (index !== -1) {
      orders[index] = { ...orders[index], ...updatedOrder };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
    }
  },

  updateOrderStatus: (id: string, status: string) => {
    orderService.updateOrder(id, { status });
  },

  async deleteOrder(id: string): Promise<void> {
    let orders = orderService.getAll();
    orders = orders.filter((o: any) => o.id !== id && o.orderNo !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));

    const numericId = String(id).replace(/\D/g, '');
    if (numericId) {
      try {
        await apiRequest(`/retailer-orders/${numericId}`, {
          method: 'DELETE'
        });
      } catch (e) {
        console.warn("Backend API DELETE order warning:", e);
      }
    }
  },

  deleteDraftOrder: (id: string) => {
    orderService.deleteOrder(id);
  },

  getPendingOrders: () => orderService.getByStatus('Submitted'),
  getApprovedOrders: () => orderService.getByStatus('Approved'),
  getRejectedOrders: () => orderService.getByStatus('Rejected'),
  getFulfilledOrders: () => orderService.getByStatus('Fulfilled')
};
