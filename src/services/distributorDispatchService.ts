import { orderService } from './orderService';
import { inventoryService } from './inventoryService';
import activityLogService from './activityLogService';
import { calculateOrderPricing } from '../utils/orderPricing';

export interface DispatchTrackingRecord {
  id: string;
  dispatchId: string;
  orderId: string;
  distributorId?: string;
  distributorCode?: string;
  distributorName?: string;
  status: 'In Transit' | 'Delivered' | 'Returned' | 'Pending Dispatch' | 'Ready to Ship' | 'Packed' | 'Dispatched';
  currentLocation: string;
  expectedDelivery: string;
  transporter: string;
  driverName?: string;
  driverMobile?: string;
  lrNumber: string;
  vehicleNumber?: string;
  lastUpdated: string;
  updatedBy: string;
  milestones: any[];
}

export const distributorDispatchService = {
  getApprovedOrders() {
    const allOrders = orderService.getAll();
    return allOrders.filter((o: any) => o.status === 'Approved');
  },

  async processDispatch(dispatchData: any, currentUser: any) {
    const {
      dispatchId,
      date,
      dispatchType,
      orderId,
      client,
      distributorId,
      distributorCode,
      distributorName,
      sourceWarehouse,
      warehouseId,
      products,
      transporter,
      lrNumber,
      vehicleNumber,
      driverName,
      driverMobile,
      remarks,
      totalItems,
      totalQuantity,
      transportCharges,
      totalValue,
      deliveryAddress,
      status,
      orderData, // The raw order object passed from UI
      expectedDeliveryDate
    } = dispatchData;

    if (orderData && orderData.id) {
      const numericId = Number(orderData.id);
      if (!isNaN(numericId) && numericId > 0) {
        const { apiRequest } = await import('./apiClient');
        const upd = await apiRequest<{ success: boolean; message?: string }>(`/retailer-orders/${numericId}`, {
          method: 'PUT',
          bodyData: { status: 'DISPATCHED' },
        });
        if (upd && upd.success === false) {
          throw new Error(upd.message || 'Failed to update distributor order status to Dispatched.');
        }
      }
      orderService.updateOrderStatus(orderData.id, 'Dispatched');
    }

    try {
      const { apiRequest } = await import('./apiClient');
      await apiRequest('/dispatches', {
        method: 'POST',
        bodyData: {
          dispatchNo: dispatchId,
          orderId: String(orderId),
          customerName: client,
          dispatchType: dispatchType,
          sourceWarehouse: sourceWarehouse,
          warehouseId: warehouseId || undefined,
          dispatchDate: date || undefined,
          totalItems: totalItems,
          quantity: totalQuantity,
          totalQuantity: totalQuantity,
          status: 'Dispatched',
          remarks: remarks || "",
          driverName: driverName || "",
          driverMobile: driverMobile || "",
          lrNumber: lrNumber || "",
          transporter: transporter || "",
          vehicleNumber: vehicleNumber || "",
          expectedDeliveryDate: expectedDeliveryDate || null,
          transportCharges: Number(transportCharges) || 0,
          products: products
        }
      });
    } catch (e) {
      console.warn("Backend API dispatch creation failed, falling back to local storage:", e);
    }

    const newDispatch: any = {
      id: Date.now().toString(),
      dispatchId,
      date,
      dispatchType,
      orderId,
      client,
      distributorId,
      distributorCode,
      distributorName,
      dispatchDate: date,
      dispatchStatus: status || 'Ready to Ship',
      podStatus: 'Pending',
      sourceWarehouse,
      warehouseId,
      totalItems,
      totalQuantity,
      transportCharges: Number(transportCharges) || 0,
      totalValue: Number(totalValue) || 0,
      deliveryAddress: deliveryAddress || orderData?.deliveryLocation || '',
      status: status || 'Ready to Ship',
      products,
      transporter,
      lrNumber,
      vehicleNumber,
      driverName,
      driverMobile,
      remarks,
      createdBy: currentUser?.fullName || 'System User',
      createdDate: new Date().toISOString().split('T')[0],
      orderGrossAmount: orderData?.items?.reduce((sum: number, i: any) => sum + (i.amount || 0), 0) || 0,
      expectedDeliveryDate: expectedDeliveryDate || orderData?.expectedDeliveryDate || ''
    };

    const dispatches = localStorage.getItem('pharma_erp_dispatches');
    const dispatchList = dispatches ? JSON.parse(dispatches) : [];
    const updatedDispatches = [newDispatch, ...dispatchList];
    localStorage.setItem('pharma_erp_dispatches', JSON.stringify(updatedDispatches));

    // 2. Deduct inventory (expand batchAllocations when product rows are aggregated)
    const warehousesStr = localStorage.getItem('pharma_erp_warehouses');
    const warehouses = warehousesStr ? JSON.parse(warehousesStr) : [];
    const wh = warehouses.find((w: any) => w.name === sourceWarehouse);
    
    if (wh) {
      for (const p of products) {
        const allocations = Array.isArray(p.batchAllocations) && p.batchAllocations.length > 0
          ? p.batchAllocations
          : (p.batchNo ? [{ batchNo: p.batchNo, dispatchQty: p.dispatchQty }] : []);
        for (const alloc of allocations) {
          if (alloc.batchNo && Number(alloc.dispatchQty) > 0) {
            await inventoryService.deductAvailableQty(alloc.batchNo, wh.id, Number(alloc.dispatchQty)).catch(() => {});
          }
        }
      }
    }

    // 3. Update Order Status locally + generate Paid Distributor GST Invoice
    if (orderData && orderData.id) {
      import('./billingService').then(({ billingService }) => {
        const seq = String(orderId || orderData.id).replace(/[^0-9]/g, '').slice(-6) || String(orderData.id);
        const pricing = calculateOrderPricing(
          (products || []).map((p: any) => ({
            quantity: Number(p.dispatchQty || 0),
            rate: Number(p.rate || p.ptr || 0),
            scheme: p.scheme,
          }))
        );
        const gross = pricing.afterDiscount;
        const gstAmt = pricing.gstAmount;
        const netTotal = pricing.netAmount;
        billingService.saveInvoice({
          id: String(orderData.id),
          invoiceNo: `DIST-INV-${new Date().getFullYear()}-${seq}`,
          invoiceType: 'DISTRIBUTOR',
          orderNo: orderId,
          dispatchNo: dispatchId,
          customerId: String(orderData.stockistId || distributorId || distributorCode || ''),
          stockistId: orderData.stockistId ? String(orderData.stockistId) : undefined,
          customerName: distributorName || client || 'Distributor',
          distributorName: distributorName || client || 'Distributor',
          distributorCode: distributorCode || '',
          date: new Date().toISOString().split('T')[0],
          dueDate: new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
          items: (products || []).map((p: any, idx: number) => {
            const qty = Number(p.dispatchQty || 0);
            const ptr = Number(p.rate || p.ptr || 0);
            const discountPercent = p.scheme === '5% Off' ? 5 : 0;
            const discounted = qty * ptr * (1 - discountPercent / 100);
            return {
              id: `${orderData.id}-${idx}`,
              productId: p.productCode || p.productName,
              productCode: p.productCode || 'PRD',
              productName: p.productName || 'Product',
              batchNo: p.batchNo || '-',
              qty,
              freeQty: 0,
              ptr,
              mrp: Math.round(ptr * 1.2 * 100) / 100,
              discountPercent,
              gstPercent: 12,
              total: Math.round(discounted * 1.12 * 100) / 100,
              stock: 9999,
            };
          }),
          subTotal: gross,
          cgstTotal: gstAmt / 2,
          sgstTotal: gstAmt / 2,
          igstTotal: 0,
          grandTotal: netTotal,
          paymentMode: 'UPI',
          status: orderData.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
          transportMode: 'Road',
          transportCompany: transporter,
          vehicleNo: vehicleNumber,
          lrNumber,
        });
        window.dispatchEvent(new Event('invoicesUpdated'));
        window.dispatchEvent(new Event('retailerOrdersUpdated'));
      });
    }

    // 4. Create Dispatch Tracking Record
    const trackingStr = localStorage.getItem('pharma_erp_dispatch_tracking');
    const trackingList = trackingStr ? JSON.parse(trackingStr) : [];
    
    const newTracking: DispatchTrackingRecord = {
      id: Date.now().toString() + '-track',
      dispatchId,
      orderId,
      distributorId,
      distributorCode,
      distributorName,
      status: 'Ready to Ship',
      currentLocation: sourceWarehouse,
      expectedDelivery: orderData?.expectedDeliveryDate || 'TBD',
      transporter,
      driverName,
      driverMobile,
      lrNumber,
      vehicleNumber,
      lastUpdated: new Date().toISOString(),
      updatedBy: currentUser?.fullName || 'System User',
      milestones: [
        {
          id: Date.now().toString() + '-m1',
          status: 'Ready to Ship',
          location: sourceWarehouse,
          date: new Date().toISOString(),
          remarks: 'Dispatch created and ready to ship',
          updatedBy: currentUser?.fullName || 'System User'
        }
      ]
    };

    const updatedTracking = [newTracking, ...trackingList];
    localStorage.setItem('pharma_erp_dispatch_tracking', JSON.stringify(updatedTracking));

    // 5. Log Activity
    try {
      activityLogService.addLog({
        userId: currentUser?.id || 'sys',
        userName: currentUser?.fullName || 'System User',
        action: `Created Dispatch ${dispatchId} for Approved Order ${orderId}`,
        module: 'Dispatch Management'
      });
    } catch(e) {}

    return newDispatch;
  }
};
