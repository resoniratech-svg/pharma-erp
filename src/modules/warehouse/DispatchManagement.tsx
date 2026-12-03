// @ts-nocheck
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Plus, Download, Filter, ChevronDown, Truck, FileText } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { applyInvoiceTemplate } from '../../documents/templates/InvoiceTemplate';
import { billingService } from '../../services/billingService';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  ActionButton,
  TableCard,
  DataTable,
  Badge,
  Drawer,
  DrawerField
} from './components/shared';
import { type Column, type BadgeVariant } from './components/shared';
import { warehouseService } from '../../services/warehouseService';
import { inventoryService, type InventoryRecord } from '../../services/inventoryService';
import activityLogService from '../../services/activityLogService';
import { warehouseTransferService } from '../../services/warehouseTransferService';
import { outwardStockService } from '../../services/outwardStockService';

import { transportChallanService } from '../../services/transportChallanService';

import { orderService } from '../../services/orderService';
import { distributorDispatchService } from '../../services/distributorDispatchService';
import { distributorMasterService } from '../../services/distributorMasterService';
import { productService } from '../../services/productService';
import { batchService } from '../../services/batchService';
import authService from '../../services/authService';
import { calculateOrderPricing } from '../../utils/orderPricing';


const formatDate = (dateString: string) => {
  if (!dateString) return "N/A";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
};

interface BatchAllocation {
  batchNo: string;
  batchId?: number;
  availableQty: number;
  dispatchQty: number;
}

interface OrderProduct {
  productName: string;
  productCode?: string;
  batchNo?: string;
  availableQty: number;
  dispatchQty: number;
  orderedQty?: number;
  rate?: number;
  scheme?: string;
  batchAllocations?: BatchAllocation[];
}

const resolveProductRate = (
  productCode?: string,
  productName?: string,
  explicitRate?: number | string
): number => {
  const numExplicit = Number(explicitRate);
  if (!isNaN(numExplicit) && numExplicit > 0) return numExplicit;

  const productsCache = productService.getProducts();
  const matchedProd = productsCache.find(
    (p: any) =>
      (productCode && p.code === productCode) ||
      (productName && p.name?.toLowerCase() === productName.toLowerCase())
  );
  if (matchedProd && Number(matchedProd.ptr) > 0) {
    return Number(matchedProd.ptr);
  }

  const matchedInv = inventoryService.getAll().find(
    (i) =>
      (productCode && i.productCode === productCode) ||
      (productName && i.productName?.toLowerCase() === productName.toLowerCase())
  );
  return matchedInv ? Number(matchedInv.ptr) || 0 : 0;
};

const sortFefoInventory = (records: InventoryRecord[]) => {
  return [...records].sort((a, b) => {
    const tA = a.expDate ? new Date(a.expDate).getTime() : Number.MAX_SAFE_INTEGER;
    const tB = b.expDate ? new Date(b.expDate).getTime() : Number.MAX_SAFE_INTEGER;
    const validA = isNaN(tA) ? Number.MAX_SAFE_INTEGER : tA;
    const validB = isNaN(tB) ? Number.MAX_SAFE_INTEGER : tB;
    return validA - validB;
  });
};

const allocateFefoBatches = (
  productCode: string | undefined,
  warehouseId: string,
  targetQty: number,
  productName?: string
): BatchAllocation[] => {
  if (!warehouseId || targetQty <= 0) return [];
  const candidates = inventoryService.getAll().filter(
    i =>
      String(i.warehouseId) === String(warehouseId) &&
      i.availableQty > 0 &&
      (productCode ? i.productCode === productCode : i.productName === productName)
  );
  const sorted = sortFefoInventory(candidates);
  const batchesCache = batchService.getAll();
  const allocations: BatchAllocation[] = [];
  let remaining = targetQty;

  for (const stock of sorted) {
    if (remaining <= 0) break;
    const take = Math.min(stock.availableQty, remaining);
    const matchedBatch = batchesCache.find(
      (b: any) => b.batchNo === stock.batchNo && (!productCode || b.productCode === productCode)
    );
    allocations.push({
      batchNo: stock.batchNo,
      batchId: matchedBatch ? Number(matchedBatch.id) : undefined,
      availableQty: stock.availableQty,
      dispatchQty: take,
    });
    remaining -= take;
  }
  return allocations;
};

const aggregateProductsByName = (items: OrderProduct[]): OrderProduct[] => {
  const map = new Map<string, OrderProduct>();
  for (const item of items) {
    const key = (item.productCode || item.productName || '').trim().toLowerCase();
    const existing = map.get(key);
    const itemAllocations: BatchAllocation[] =
      item.batchAllocations && item.batchAllocations.length > 0
        ? item.batchAllocations
        : item.batchNo && item.batchNo !== '-'
          ? [{
              batchNo: item.batchNo,
              availableQty: Number(item.availableQty) || 0,
              dispatchQty: Number(item.dispatchQty) || 0,
            }]
          : [];

    if (!existing) {
      map.set(key, {
        ...item,
        availableQty: Number(item.availableQty) || 0,
        dispatchQty: Number(item.dispatchQty) || 0,
        batchAllocations: itemAllocations,
      });
    } else {
      existing.availableQty += Number(item.availableQty) || 0;
      existing.dispatchQty += Number(item.dispatchQty) || 0;
      if (item.orderedQty !== undefined) {
        existing.orderedQty = (existing.orderedQty || 0) + item.orderedQty;
      }
      existing.batchAllocations = [...(existing.batchAllocations || []), ...itemAllocations];
    }
  }
  return Array.from(map.values());
};

interface Dispatch {
  id: string;
  dispatchId: string;
  date: string;
  dispatchType?: string;
  orderId: string;
  client: string;
  sourceWarehouse: string;
  warehouseId?: number;
  totalItems: number;
  totalQuantity: number;
  status: 'Draft' | 'Processing' | 'Ready to Ship' | 'Packed' | 'Dispatched' | 'In Transit' | 'Delivered' | 'Cancelled';
  products: OrderProduct[];
  transporter: string;
  lrNumber: string;
  vehicleNumber?: string;
  driverName?: string;
  driverMobile?: string;
  expectedDeliveryDate?: string;
  transportCharges?: number;
  totalValue?: number;
  deliveryAddress?: string;
  remarks?: string;
  createdBy: string;
  createdDate: string;
}

export default function DispatchManagement() {
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dispatches, setDispatches] = useState<Dispatch[]>([]);
  
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [selectedDispatch, setSelectedDispatch] = useState<Dispatch | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newOrder, setNewOrder] = useState('');
  const [newCustomer, setNewCustomer] = useState('');
  const [newWarehouse, setNewWarehouse] = useState('');
  const [newTransporter, setNewTransporter] = useState('');
  const [newLRNumber, setNewLRNumber] = useState('');
  const [newVehicle, setNewVehicle] = useState('');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverMobile, setNewDriverMobile] = useState('');
  const [newRemarks, setNewRemarks] = useState('');
  const [newExpectedDeliveryDate, setNewExpectedDeliveryDate] = useState('');
  const [newTransportCharges, setNewTransportCharges] = useState('');
  const [newStatus, setNewStatus] = useState<Dispatch['status']>('Ready to Ship');
  const [newProducts, setNewProducts] = useState<OrderProduct[]>([]);

  const [showTransporterDropdown, setShowTransporterDropdown] = useState(false);
  const [transporters, setTransporters] = useState<string[]>(['Delhivery', 'VRL Logistics', 'Gati', 'Blue Dart', 'DTDC', 'Trackon', 'Other']);
  const [showDriverDropdown, setShowDriverDropdown] = useState(false);
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false);
  const [knownDrivers, setKnownDrivers] = useState<{name: string, mobile: string}[]>([]);
  const [knownVehicles, setKnownVehicles] = useState<string[]>([]);

  const [eligibleWarehouses, setEligibleWarehouses] = useState<any[]>([]);
  const [showEligibleWarehouseDropdown, setShowEligibleWarehouseDropdown] = useState(false);
  const [eligibleWarehouseSearch, setEligibleWarehouseSearch] = useState('');

  const [dispatchType, setDispatchType] = useState('');
  const [destinationWarehouse, setDestinationWarehouse] = useState('');
  const [dispatchAddress, setDispatchAddress] = useState('');
  const [referenceSearch, setReferenceSearch] = useState('');
  const [showReferenceDropdown, setShowReferenceDropdown] = useState(false);
  const [selectedReference, setSelectedReference] = useState<any>(null);

  const [allTransfers, setAllTransfers] = useState<any[]>([]);
  const [allOutwards, setAllOutwards] = useState<any[]>([]);
  const [allApprovedOrders, setAllApprovedOrders] = useState<any[]>([]);
  const [distributorQueueOrders, setDistributorQueueOrders] = useState<any[]>([]);
  const [activeQueueTab, setActiveQueueTab] = useState<'ready' | 'history'>('ready');

  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [availableInventory, setAvailableInventory] = useState<InventoryRecord[]>([]);
  const [selectedInventoryId, setSelectedInventoryId] = useState('');

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreateModal(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  const refreshDistributorOrdersQueue = useCallback(() => {
    orderService.loadOrders().then((loaded) => {
      const distOrders = (loaded || []).filter((o: any) => o.isDistributorOrder !== false);
      setDistributorQueueOrders(distOrders.filter((o: any) => o.status === 'Approved'));
      setAllApprovedOrders(distOrders.filter((o: any) => o.status === 'Approved' && o.paymentStatus === 'Paid'));
    }).catch(() => {
      const fallback = distributorDispatchService.getApprovedOrders();
      setDistributorQueueOrders(fallback);
      setAllApprovedOrders(fallback);
    });
  }, []);

  useEffect(() => {
    inventoryService.loadInventory().catch(() => []);
    warehouseService.loadWarehouses?.().then((loadedWhs: any[]) => {
      if (Array.isArray(loadedWhs) && loadedWhs.length > 0) {
        setWarehouses(loadedWhs.filter((w: any) => w.status === 'Active'));
      }
    }).catch(() => {});

    transportChallanService.loadDispatches().then((data) => {
      setDispatches(data);
      const vehicles = Array.from(new Set(data.map((d: any) => d.vehicleNumber).filter(Boolean))) as string[];
      setKnownVehicles(vehicles);
      
      const driversMap = new Map<string, string>();
      data.forEach((d: any) => {
        if (d.driverName) {
          driversMap.set(d.driverName, d.driverMobile || '');
        }
      });
      setKnownDrivers(Array.from(driversMap.entries()).map(([name, mobile]) => ({name, mobile})));
    });
    
    const whs = warehouseService.getAll();
    setWarehouses(whs.filter((w: any) => w.status === 'Active'));

    warehouseTransferService.getAll().then(async (data) => {
      const products = await productService.loadProducts();
      const batches = await batchService.loadBatches();
      const whsAll = warehouseService.getAll();
      const enrichedData = data.map((r: any) => {
        const fromWh = whsAll.find((w: any) => String(w.id) === String(r.fromWarehouseId));
        const toWh = whsAll.find((w: any) => String(w.id) === String(r.toWarehouseId));
        const enrichedItems = (r.items || []).map((item: any) => {
          const product = products.find((p: any) => String(p.id) === String(item.productId) || p.name === item.product?.name || p.code === item.product?.code);
          const batch = batches.find((b: any) => String(b.id) === String(item.batchId) || b.batchNo === item.batch?.batchNumber || b.batchNumber === item.batch?.batchNumber);
          return {
            ...item,
            productName: item.product?.name || product?.name || item.productName || (item.productId ? `Product ${item.productId}` : 'Medicine'),
            batchNo: item.batch?.batchNumber || batch?.batchNo || batch?.batchNumber || item.batchNo || (item.batchId ? `Batch ${item.batchId}` : '-'),
            quantity: Number(item.quantity) || 0,
          };
        });
        return {
          ...r,
          fromWarehouseName: fromWh ? fromWh.name : `Warehouse ${r.fromWarehouseId}`,
          toWarehouseName: toWh ? toWh.name : `Warehouse ${r.toWarehouseId}`,
          items: enrichedItems,
        };
      });
      setAllTransfers(enrichedData);
    });
    outwardStockService.getAll().then(async (data) => {
      const products = await productService.loadProducts();
      const batches = await batchService.loadBatches();
      const whsAll = warehouseService.getAll();

      const enrichedData = data.map((r: any) => {
        const wh = whsAll.find((w: any) => String(w.id) === String(r.warehouseId));
        return {
          ...r,
          warehouseName: wh ? wh.name : r.warehouseName || `Warehouse ${r.warehouseId}`,
          items: (r.items || []).map((item: any) => {
            const product = products.find((p: any) => String(p.id) === String(item.productId));
            const batch = batches.find((b: any) => String(b.id) === String(item.batchId));
            return {
              ...item,
              productName: product ? product.name : `Product ${item.productId}`,
              batchNo: batch ? batch.batchNumber : `Batch ${item.batchId}`
            };
          })
        };
      });
      setAllOutwards(enrichedData);
    });
    refreshDistributorOrdersQueue();
    distributorMasterService.load().catch(() => {});

    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('retailerOrdersUpdated', refreshDistributorOrdersQueue);
    window.addEventListener('invoicesUpdated', refreshDistributorOrdersQueue);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('retailerOrdersUpdated', refreshDistributorOrdersQueue);
      window.removeEventListener('invoicesUpdated', refreshDistributorOrdersQueue);
    };
  }, [refreshDistributorOrdersQueue]);

  const handleWarehouseChange = (warehouseName: string) => {
    setNewWarehouse(warehouseName);
    setNewProducts([]);
    setSelectedInventoryId('');
    const wh = warehouses.find((w: any) => w.name === warehouseName);
    if (wh) {
      setAvailableInventory(inventoryService.getByWarehouse(wh.id));
    } else {
      setAvailableInventory([]);
    }
  };

  const resetCreateForm = useCallback(() => {
    setNewDate(new Date().toISOString().split('T')[0]);
    setNewOrder('');
    setNewCustomer('');
    setNewWarehouse('');
    setNewTransporter('');
    setNewLRNumber('');
    setNewVehicle('');
    setNewDriverName('');
    setNewDriverMobile('');
    setNewRemarks('');
    setNewExpectedDeliveryDate('');
    setNewTransportCharges('');
    setNewStatus('Ready to Ship');
    setNewProducts([]);
    setSelectedInventoryId('');
    setDispatchType('');
    setDestinationWarehouse('');
    setDispatchAddress('');
    setReferenceSearch('');
    setSelectedReference(null);
  }, []);

  const applyOutwardPrefill = useCallback((record: any) => {
    if (!record) return;
    setSelectedReference(record);
    setShowReferenceDropdown(false);
    setReferenceSearch(record.dispatchNo || '');
    setNewOrder(record.dispatchNo || '');

    const whsAll = warehouseService.getAll();
    const resolvedWh =
      record.warehouseName ||
      whsAll.find((w: any) => String(w.id) === String(record.warehouseId))?.name ||
      '';
    setNewWarehouse(resolvedWh);
    setNewCustomer(record.client || '');
    setDispatchAddress(record.address || '');

    if (record.date) {
      const formattedDate =
        typeof record.date === 'string' && record.date.includes('T')
          ? record.date.split('T')[0]
          : String(record.date);
      setNewDate(formattedDate);
    }

    setNewTransporter(record.transporter || '');
    setNewLRNumber(record.lrNumber || '');
    setNewVehicle(record.vehicleNumber || '');
    setNewDriverName(record.driverName || '');
    setNewDriverMobile(record.driverMobile || '');
    setNewRemarks(record.remarks || '');
    setNewTransportCharges(
      record.transportCharges !== undefined &&
        record.transportCharges !== null &&
        record.transportCharges !== ''
        ? String(record.transportCharges)
        : ''
    );
    setNewStatus((record.status as Dispatch['status']) || 'Processing');

    if (record.expectedDeliveryDate) {
      let formatted = record.expectedDeliveryDate;
      if (typeof record.expectedDeliveryDate === 'string' && record.expectedDeliveryDate.includes('T')) {
        formatted = record.expectedDeliveryDate.split('T')[0];
      }
      setNewExpectedDeliveryDate(formatted);
    } else {
      setNewExpectedDeliveryDate('');
    }

    const batchesCache = batchService.getAll();
    const productsCache = productService.getProducts();

    const mapped = (record.products || record.items || []).map((p: any) => {
      const foundBatch = batchesCache.find((b: any) => String(b.id) === String(p.batchId) || b.batchNo === p.batchNo);
      const foundProduct = productsCache.find((prod: any) => String(prod.id) === String(p.productId) || prod.name === p.productName);
      const qty = p.dispatchQty ?? p.quantity ?? 0;
      const resolvedName = p.productName || p.product || p.product?.name || foundProduct?.name || `Product ${p.productId || ''}`;
      const resolvedCode = p.productCode || foundProduct?.code;
      return {
        productName: resolvedName,
        productCode: resolvedCode,
        batchNo: p.batchNo || p.batchNumber || p.batch?.batchNumber || foundBatch?.batchNo || foundBatch?.batchNumber || (p.batchId ? `Batch ${p.batchId}` : '-'),
        availableQty: p.availableQty ?? p.stock ?? p.quantity ?? 0,
        dispatchQty: qty,
        rate: resolveProductRate(resolvedCode, resolvedName, p.rate ?? p.ptr),
        batchAllocations: p.batchAllocations || (p.batchId || p.batchNo ? [{
          batchNo: p.batchNo || p.batchNumber || p.batch?.batchNumber || foundBatch?.batchNo || foundBatch?.batchNumber || '',
          batchId: p.batchId ? Number(p.batchId) : (foundBatch ? Number(foundBatch.id) : undefined),
          availableQty: p.availableQty ?? p.stock ?? p.quantity ?? 0,
          dispatchQty: qty,
        }] : []),
      };
    });
    setNewProducts(aggregateProductsByName(mapped));
  }, []);

  const applyDistributorOrderPrefill = useCallback((record: any, warehouseList?: any[]) => {
    if (!record) return;
    const pool =
      warehouseList && warehouseList.length > 0
        ? warehouseList
        : warehouses.length > 0
          ? warehouses
          : warehouseService.getAll().filter((w: any) => w.status === 'Active');

    const matchedDist = distributorMasterService.getAll().find(
      (d: any) =>
        (record.distributorCode && d.code === record.distributorCode) ||
        (record.distributorName && d.name?.toLowerCase() === record.distributorName.toLowerCase())
    );
    setSelectedReference(record);
    setShowReferenceDropdown(false);
    setReferenceSearch(record.orderNo || '');
    setNewOrder(record.orderNo || '');
    setNewWarehouse('');
    setNewCustomer(record.distributorName || '');
    setDispatchAddress(record.deliveryLocation || matchedDist?.address || '');
    setNewProducts([]);

    if (record.expectedDeliveryDate) {
      let formatted = record.expectedDeliveryDate;
      if (record.expectedDeliveryDate.includes('-')) {
        const parts = record.expectedDeliveryDate.split('-');
        if (parts.length === 3 && parts[2].length === 4) {
          formatted = `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
      }
      setNewExpectedDeliveryDate(formatted);
    } else {
      setNewExpectedDeliveryDate('');
    }

    const orderProducts = record.items || [];
    const validWarehouses = pool.filter((wh: any) =>
      orderProducts.every((p: any) => {
        const productStock = inventoryService
          .getByProduct(p.productCode)
          .filter((i) => i.warehouseId === wh.id && i.availableQty > 0);
        const totalAvailable = productStock.reduce((sum, item) => sum + item.availableQty, 0);
        return totalAvailable > 0;
      })
    );
    setEligibleWarehouses(validWarehouses.length > 0 ? validWarehouses : pool);
  }, [warehouses]);

  useEffect(() => {
    const state = location.state as {
      fromOutward?: boolean;
      outwardRecord?: any;
      fromDistributorOrder?: boolean;
      distributorOrder?: any;
    } | null;
    if (state?.fromOutward && state?.outwardRecord) {
      setDispatchType('Outward Stock');
      applyOutwardPrefill(state.outwardRecord);
      setShowCreateModal(true);
      navigate(location.pathname, { replace: true, state: null });
    } else if (state?.fromDistributorOrder && state?.distributorOrder) {
      setActiveQueueTab('ready');
      resetCreateForm();
      setDispatchType('Distributor Order');
      applyDistributorOrderPrefill(state.distributorOrder);
      setShowCreateModal(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate, applyOutwardPrefill, applyDistributorOrderPrefill, resetCreateForm]);

  useEffect(() => {
    if (dispatchType === 'Distributor Order' && selectedReference && warehouses.length > 0 && eligibleWarehouses.length === 0) {
      setEligibleWarehouses(warehouses);
    }
  }, [dispatchType, selectedReference, warehouses, eligibleWarehouses.length]);

  const handleDispatchTypeChange = (val: string) => {
    setDispatchType(val);
    setSelectedReference(null);
    setNewOrder('');
    setReferenceSearch('');
    setNewProducts([]);
    setNewWarehouse('');
    setDestinationWarehouse('');
    setNewCustomer('');
    setDispatchAddress('');
    setNewTransporter('');
    setNewLRNumber('');
    setNewVehicle('');
    setNewDriverName('');
    setNewDriverMobile('');
    setNewRemarks('');
    setNewExpectedDeliveryDate('');
    setNewTransportCharges('');
    setNewStatus('Ready to Ship');
  };

  const isOrderOutOfStock = (record: any) => {
    const orderProducts = record.items || [];
    if (orderProducts.length === 0) return true;
    const validWarehouses = warehouses.filter(wh => {
      return orderProducts.every((p: any) => {
        const productStock = inventoryService.getByProduct(p.productCode)
          .filter(i => i.warehouseId === wh.id && i.availableQty > 0);
        const totalAvailable = productStock.reduce((sum, item) => sum + item.availableQty, 0);
        return totalAvailable > 0;
      });
    });
    return validWarehouses.length === 0;
  };

  const handleReferenceSelect = (record: any) => {
    setSelectedReference(record);
    setShowReferenceDropdown(false);
    
    if (dispatchType === 'Warehouse Transfer') {
      setReferenceSearch(record.transferNo);
      setNewOrder(record.transferNo);
      setNewWarehouse(record.fromWarehouseName);
      setDestinationWarehouse(record.toWarehouseName);

      const mappedProducts = (record.items || []).map((item: any) => {
        const pName = item.productName || item.product?.name || `Product ${item.productId}`;
        const pCode = item.productCode || item.product?.code;
        return {
          productName: pName,
          productCode: pCode,
          batchNo: item.batchNo || item.batch?.batchNumber || `Batch ${item.batchId}`,
          availableQty: Number(item.quantity) || 0,
          dispatchQty: Number(item.quantity) || 0,
          rate: resolveProductRate(pCode, pName, item.rate ?? item.ptr ?? item.product?.ptr),
          batchAllocations: [{
            batchNo: item.batchNo || item.batch?.batchNumber || '',
            batchId: item.batchId ? Number(item.batchId) : undefined,
            availableQty: Number(item.quantity) || 0,
            dispatchQty: Number(item.quantity) || 0,
          }],
        };
      });

      if (mappedProducts.length > 0) {
        setNewProducts(aggregateProductsByName(mappedProducts));
      } else {
        const sourceInv = inventoryService.getByWarehouse(String(record.fromWarehouseId));
        setAvailableInventory(sourceInv);
        if (sourceInv.length === 1) {
          setNewProducts([{
            productName: sourceInv[0].productName,
            productCode: sourceInv[0].productCode,
            batchNo: sourceInv[0].batchNo,
            availableQty: sourceInv[0].availableQty,
            dispatchQty: sourceInv[0].availableQty,
            rate: resolveProductRate(sourceInv[0].productCode, sourceInv[0].productName, sourceInv[0].ptr),
          }]);
        } else {
          setNewProducts([]);
        }
      }
    } else if (dispatchType === 'Distributor Order') {
      applyDistributorOrderPrefill(record);
    } else {
      applyOutwardPrefill(record);
    }
  };

  const handleWarehouseSelect = (wh: any) => {
    setNewWarehouse(wh.name);
    setEligibleWarehouseSearch('');
    setShowEligibleWarehouseDropdown(false);
    
    if (dispatchType === 'Distributor Order' && selectedReference) {
      const whId = String(wh.id);
      const groupedOrderItems = new Map<string, { productCode?: string; productName: string; quantity: number; rate?: number; scheme?: string }>();

      (selectedReference.items || []).forEach((p: any) => {
        const key = (p.productCode || p.productName || p.product || '').trim().toLowerCase();
        const existing = groupedOrderItems.get(key);
        if (!existing) {
          groupedOrderItems.set(key, {
            productCode: p.productCode,
            productName: p.productName || p.product || p.productCode || 'Product',
            quantity: Number(p.quantity) || 0,
            rate: Number(p.ptr ?? p.rate) || 0,
            scheme: p.scheme || '',
          });
        } else {
          existing.quantity += Number(p.quantity) || 0;
        }
      });

      const mapped: OrderProduct[] = [];
      groupedOrderItems.forEach((p) => {
        const inv = inventoryService
          .getAll()
          .filter(
            (i) =>
              String(i.warehouseId) === whId &&
              i.availableQty > 0 &&
              (p.productCode ? i.productCode === p.productCode : i.productName === p.productName)
          );
        const totalAvailable = inv.reduce((sum, stock) => sum + stock.availableQty, 0);
        const effectiveAvail = totalAvailable > 0 ? totalAvailable : p.quantity;
        const dispatchQty = Math.min(p.quantity, effectiveAvail);
        const allocations = totalAvailable > 0 ? allocateFefoBatches(p.productCode, whId, dispatchQty, p.productName) : [];
        const pName = inv[0]?.productName || p.productName;
        const pCode = p.productCode || inv[0]?.productCode;

        mapped.push({
          productName: pName,
          productCode: pCode,
          batchNo: allocations[0]?.batchNo || 'BATCH-WH',
          availableQty: effectiveAvail,
          dispatchQty,
          orderedQty: p.quantity,
          rate: resolveProductRate(pCode, pName, p.rate || inv[0]?.ptr),
          scheme: p.scheme || '',
          batchAllocations: allocations,
        });
      });

      setNewProducts(mapped);
    }
  };

  const handleAddProduct = () => {
    if (!selectedInventoryId) return;
    const inv = availableInventory.find(i => i.id === selectedInventoryId);
    if (!inv) return;

    if (newProducts.some(p => p.productName === inv.productName && p.batchNo === inv.batchNo)) {
      alert("This product batch is already added.");
      return;
    }

    setNewProducts([...newProducts, {
      productName: inv.productName,
      batchNo: inv.batchNo,
      availableQty: inv.availableQty,
      dispatchQty: 1
    }]);
    setSelectedInventoryId('');
  };

  const handleRemoveProduct = (index: number) => {
    const updated = [...newProducts];
    updated.splice(index, 1);
    setNewProducts(updated);
  };

  const handleProductQtyChange = (index: number, val: string) => {
    const qty = parseInt(val, 10) || 0;
    const updated = [...newProducts];
    updated[index].dispatchQty = qty;
    setNewProducts(updated);
  };

  const autoCalculatedSummary = useMemo(() => {
    const totalItems = newProducts.length;
    const totalQuantity = newProducts.reduce((acc, curr) => acc + (Number(curr.dispatchQty) || 0), 0);
    const pricing = calculateOrderPricing(
      newProducts.map((curr) => ({
        quantity: Number(curr.dispatchQty) || 0,
        rate: Number(curr.rate) || 0,
        scheme: curr.scheme,
      }))
    );
    const transportCharges = Math.max(0, parseFloat(newTransportCharges) || 0);
    const totalValue = Math.round((pricing.netAmount + transportCharges) * 100) / 100;
    return {
      totalItems,
      totalQuantity,
      itemsValue: pricing.afterDiscount,
      gstAmount: pricing.gstAmount,
      transportCharges,
      totalValue,
    };
  }, [newProducts, newTransportCharges]);

  const filteredData = useMemo(() => {
    return dispatches.filter((item) => {
      const matchSearch = (item.dispatchId || '').toLowerCase().includes(search.toLowerCase()) || 
                          (item.orderId || '').toLowerCase().includes(search.toLowerCase()) || 
                          (item.client || '').toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      return matchSearch && matchStatus;
    });
  }, [dispatches, search, statusFilter]);

  const columns: Column<Dispatch>[] = [
    { key: 'dispatchId', label: 'Dispatch No', render: (row) => <span className="font-semibold text-slate-900">{row.dispatchId}</span> },
    { key: 'date', label: 'Dispatch Date', render: (row) => <span className="text-slate-600">{formatDate(row.date)}</span> },
    { key: 'orderId', label: 'Reference Number', render: (row) => <span className="text-slate-700">{row.orderId}</span> },
    { key: 'dispatchType' as any, label: 'Dispatch Type', render: (row) => <span className="text-slate-600">{row.dispatchType || 'Outward Stock'}</span> },
    { key: 'client', label: 'Customer / Destination', render: (row) => <span className="font-medium text-slate-800">{row.client}</span> },
    { key: 'sourceWarehouse', label: 'Source Warehouse' },
    { key: 'totalItems', label: 'Total Items', render: (row) => <span className="text-slate-600">{row.totalItems}</span> },
    { key: 'totalQuantity', label: 'Total Quantity', render: (row) => <span className="text-slate-600 font-medium">{row.totalQuantity}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        let variant: BadgeVariant = 'neutral';
        const st = (row.status || '').toUpperCase();
        if (st === 'READY TO SHIP' || st === 'PENDING' || st === 'PROCESSING') variant = 'info';
        if (st === 'PACKED') variant = 'purple';
        if (st === 'DISPATCHED' || st === 'IN_TRANSIT' || st === 'IN TRANSIT') variant = 'warning';
        if (st === 'DELIVERED' || st === 'SUCCESS') variant = 'success';
        if (st === 'CANCELLED') variant = 'danger';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setSelectedDispatch(row)}
            className="text-[#163c78] font-medium hover:text-[#0c1f3d]"
          >
            View
          </button>
          {row.dispatchType === 'Distributor Order' && (
            <button
              onClick={() => {
                const gross = (row.products || []).reduce((sum: number, p: any) => {
                  const qty = Number(p.dispatchQty ?? p.quantity ?? p.qty ?? 0);
                  const rate = resolveProductRate(p.productCode, p.productName, p.rate ?? p.ptr);
                  return sum + qty * rate;
                }, 0);
                const gst = Math.round(gross * 0.12 * 100) / 100;
                const net = Math.round((gross + gst) * 100) / 100;
                const seq = String(row.orderId || row.id).replace(/[^0-9]/g, '').slice(-6) || String(row.id);
                const invNo = `DIST-INV-${new Date().getFullYear()}-${seq}`;
                const doc = new jsPDF();
                applyInvoiceTemplate(
                  doc,
                  {
                    invoiceNo: invNo,
                    orderNo: row.orderId,
                    dispatchNo: row.dispatchId,
                    date: row.date,
                    dueDate: row.expectedDeliveryDate || row.date,
                    distributorName: 'MJ Healthcare Pvt. Ltd.',
                    retailer: row.client,
                    billingAddress: row.deliveryAddress || '',
                    subtotal: gross,
                    gstAmount: gst,
                    amount: net,
                    status: 'Paid',
                    transportMode: 'Road',
                    transportCompany: row.transporter || '-',
                    vehicleNo: row.vehicleNumber || '-',
                    lrNumber: row.lrNumber || '-',
                    items: (row.products || []).map((p: any) => ({
                      productName: p.productName,
                      productCode: p.productCode || '',
                      batchNumber: p.batchNo || '-',
                      quantity: Number(p.dispatchQty ?? p.quantity ?? 1),
                      unitPrice: resolveProductRate(p.productCode, p.productName, p.rate ?? p.ptr),
                      gstPct: 12,
                      lineAmount: Number(p.dispatchQty ?? p.quantity ?? 1) * resolveProductRate(p.productCode, p.productName, p.rate ?? p.ptr),
                    })),
                  },
                  'ROLE_DISTRIBUTOR'
                );
                doc.save(`${invNo}.pdf`);
              }}
              className="text-slate-500 hover:text-[#163c78]"
              title="Download Invoice PDF"
            >
              <FileText className="w-4 h-4" />
            </button>
          )}
        </div>
      )
    }
  ];

  const getFormattedDate = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
  };

  const handleExportExcel = () => {
    const exportData = filteredData.map(row => ({
      'Dispatch No': row.dispatchId,
      'Dispatch Date': formatDate(row.date),
      'Reference Number': row.orderId,
      'Dispatch Type': row.dispatchType || 'Outward Stock',
      'Customer / Destination': row.client,
      'Source Warehouse': row.sourceWarehouse,
      'Total Items': row.totalItems,
      'Total Quantity': row.totalQuantity,
      'Transporter': row.transporter,
      'LR Number': row.lrNumber,
      'Status': row.status
    }));
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Dispatches');
    XLSX.writeFile(workbook, `dispatch_list_${getFormattedDate()}.xlsx`);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const headers = ['Dispatch No', 'Dispatch Date', 'Reference Number', 'Dispatch Type', 'Customer / Destination', 'Source Warehouse', 'Total Items', 'Total Quantity', 'Transporter', 'LR Number', 'Status'];
    const csvContent = [
      headers.join(','),
      ...filteredData.map(row => 
        [
          `"${row.dispatchId}"`, `"${formatDate(row.date)}"`, `"${row.orderId}"`, `"${row.dispatchType || 'Outward Stock'}"`, `"${row.client}"`,
          `"${row.sourceWarehouse}"`, row.totalItems, row.totalQuantity, `"${row.transporter}"`, `"${row.lrNumber}"`, `"${row.status}"`
        ].join(',')
      )
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `dispatch_list_${getFormattedDate()}.csv`;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const handleSaveDispatch = async () => {
    if (!dispatchType) return alert("Dispatch Type is required.");
    if (!selectedReference) return alert("Please select a valid reference.");
    
    const today = new Date();
    today.setHours(0,0,0,0);
    const selDate = new Date(newDate);
    selDate.setHours(0,0,0,0);
    if (selDate > today) return alert("Dispatch Date cannot be a future date.");

    const tTransporter = newTransporter.trim();
    const tVehicle = newVehicle.trim();
    const tTransportCharges = Math.max(0, parseFloat(newTransportCharges) || 0);

    const tLR = newLRNumber.trim();
    if (tLR && tLR.length > 30) return alert("LR Number cannot exceed 30 characters.");
    if (tLR && dispatches.some(d => d.lrNumber && d.lrNumber.trim().toLowerCase() === tLR.toLowerCase())) {
       return alert("LR Number must be unique.");
    }

    const tDriver = newDriverName.trim();
    if (tDriver && tDriver.length > 100) return alert("Driver Name cannot exceed 100 characters.");
    if (tDriver && !/^[A-Za-z\s]+$/.test(tDriver)) return alert("Driver Name can only contain alphabets and spaces.");

    const tMobile = newDriverMobile.trim();
    if (tMobile && !/^\d{10}$/.test(tMobile)) return alert("Driver Mobile must be exactly 10 digits (no alphabets or special characters).");

    const tRemarks = newRemarks.trim().substring(0, 250);

    if (newProducts.length === 0) return alert("At least one product must be added to dispatch.");
    
    let totalQty = 0;
    for (const p of newProducts) {
      if (p.dispatchQty > p.availableQty) {
        return alert(`Dispatch quantity for ${p.productName} cannot exceed available quantity (${p.availableQty}).`);
      }
      totalQty += p.dispatchQty;
    }

    if (totalQty <= 0) return alert("Total dispatch quantity must be greater than zero.");

    const currentUser = authService.getCurrentUser() || { fullName: 'System' };
    const dispatchId = `DSP-${new Date().getFullYear()}-${String(dispatches.length + 1).padStart(4, '0')}`;
    
    if (dispatchType === 'Distributor Order') {
      const selectedWh = warehouses.find((w: any) => w.name === newWarehouse);
      const whId = selectedWh?.id ? String(selectedWh.id) : '';
      const finalProducts = newProducts
        .filter(p => p.dispatchQty > 0)
        .map(p => {
          const allocations = whId
            ? allocateFefoBatches(p.productCode, whId, p.dispatchQty, p.productName)
            : (p.batchAllocations || []);
          return {
            ...p,
            batchNo: allocations[0]?.batchNo || p.batchNo || '',
            batchAllocations: allocations,
          };
        });

      const dispatchData = {
        dispatchId,
        date: newDate,
        dispatchType,
        orderId: newOrder,
        client: newCustomer,
        distributorId: selectedReference?.distributorId || selectedReference?.distributorCode,
        distributorCode: selectedReference?.distributorCode,
        distributorName: newCustomer,
        sourceWarehouse: newWarehouse,
        warehouseId: whId ? Number(whId) : undefined,
        products: finalProducts,
        transporter: tTransporter,
        lrNumber: tLR,
        vehicleNumber: tVehicle,
        driverName: tDriver,
        driverMobile: tMobile,
        remarks: tRemarks,
        totalItems: finalProducts.length,
        totalQuantity: totalQty,
        transportCharges: tTransportCharges,
        totalValue: autoCalculatedSummary.totalValue,
        deliveryAddress: dispatchAddress.trim() || undefined,
        status: newStatus || 'Ready to Ship',
        orderData: selectedReference,
        expectedDeliveryDate: newExpectedDeliveryDate
      };
      
      try {
        const newDispatchObj: any = await distributorDispatchService.processDispatch(dispatchData, currentUser);
        const updatedDispatches = [newDispatchObj, ...dispatches];
        setDispatches(updatedDispatches);
        refreshDistributorOrdersQueue();
        setShowCreateModal(false);
        resetCreateForm();
        setActiveQueueTab('history');
      } catch (err: any) {
        alert(err?.message || 'Unable to create dispatch for this distributor order.');
      }
      return;
    }

    const selectedWh = warehouses.find((w: any) => w.name === newWarehouse);
    const resolvedWhId = selectedWh?.id ? Number(selectedWh.id) : (selectedReference?.warehouseId ? Number(selectedReference.warehouseId) : undefined);

    const newDispatchObj: Dispatch = {
      id: Date.now().toString(),
      dispatchId,
      date: newDate,
      dispatchType,
      orderId: newOrder,
      client: dispatchType === 'Warehouse Transfer' ? destinationWarehouse : newCustomer,
      sourceWarehouse: newWarehouse,
      warehouseId: resolvedWhId,
      totalItems: newProducts.length,
      totalQuantity: totalQty,
      status: newStatus || 'Ready to Ship',
      products: [...newProducts],
      transporter: tTransporter,
      lrNumber: tLR,
      vehicleNumber: tVehicle,
      driverName: tDriver,
      driverMobile: tMobile,
      expectedDeliveryDate: newExpectedDeliveryDate || undefined,
      transportCharges: tTransportCharges,
      totalValue: autoCalculatedSummary.totalValue,
      deliveryAddress: dispatchAddress.trim() || undefined,
      remarks: tRemarks,
      createdBy: currentUser?.fullName || 'System User',
      createdDate: formatDate(new Date().toISOString().split('T')[0])
    };

    if (dispatchType === 'Warehouse Transfer' && selectedReference?.id) {
      warehouseTransferService.updateStatus(String(selectedReference.id), 'In Transit').catch(() => {});
    }

    transportChallanService.createDispatch(newDispatchObj)
      .then(() => {
        transportChallanService.loadDispatches().then((data) => {
          setDispatches(data);
        });
      })
      .catch((err: any) => {
        alert(err.message || "Failed to save dispatch");
      });

    try {
        activityLogService.addLog({
          userId: currentUser?.id || 'sys',
          userName: currentUser?.fullName || 'System User',
          action: `Created Dispatch ${dispatchId} for Order ${newOrder}`,
          module: 'Dispatch Management'
        });
    } catch(e) {}
    
    setShowCreateModal(false);
    resetCreateForm();
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      setShowCreateModal(false);
    }
  };

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Dispatch Management"
        subtitle="Manage pick, pack, and ship operations."
        actions={
          <div className="relative inline-block text-left" ref={exportMenuRef}>
            <ActionButton 
              variant="secondary" 
              icon={<Download className="w-4 h-4" />}
              onClick={() => setShowExportMenu(!showExportMenu)}
            >
              Export List
              <ChevronDown className="w-3 h-3 ml-1" />
            </ActionButton>
            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                <div className="py-1" role="menu" aria-orientation="vertical">
                  <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export as Excel (.xlsx)</button>
                  <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export as CSV (.csv)</button>
                </div>
              </div>
            )}
          </div>
        }
      />

      <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg w-fit mb-6">
        <button
          type="button"
          onClick={() => setActiveQueueTab('ready')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${activeQueueTab === 'ready' ? 'bg-white text-[#163c78] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          Ready For Dispatch ({distributorQueueOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveQueueTab('history')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${activeQueueTab === 'history' ? 'bg-white text-[#163c78] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          Dispatch History ({dispatches.length})
        </button>
      </div>

      {activeQueueTab === 'ready' ? (
        <TableCard>
          <DataTable
            columns={[
              { key: 'orderNo', label: 'Order No', render: (row: any) => <span className="font-semibold text-slate-900">{row.orderNo}</span> },
              { key: 'distributorName', label: 'Distributor', render: (row: any) => <span className="font-medium text-slate-800">{row.distributorName}</span> },
              { key: 'date', label: 'Order Date', render: (row: any) => <span className="text-slate-600">{formatDate(row.date)}</span> },
              { key: 'totalAmount', label: 'Order Value (Inc. GST)', render: (row: any) => <span className="font-bold text-slate-800">₹{Number(row.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span> },
              {
                key: 'paymentStatus',
                label: 'Payment Status',
                render: (row: any) => (
                  <Badge variant={row.paymentStatus === 'Paid' ? 'success' : 'warning'}>
                    {row.paymentStatus === 'Paid' ? 'Paid' : 'Pending Payment'}
                  </Badge>
                ),
              },
              { key: 'status', label: 'Order Status', render: (row: any) => <Badge variant="info">{row.status}</Badge> },
              {
                key: 'actions',
                label: 'Actions',
                render: (row: any) =>
                  row.paymentStatus === 'Paid' ? (
                    <ActionButton
                      icon={<Truck className="w-4 h-4" />}
                      onClick={() => {
                        resetCreateForm();
                        setDispatchType('Distributor Order');
                        applyDistributorOrderPrefill(row);
                        setShowCreateModal(true);
                      }}
                    >
                      Create Dispatch
                    </ActionButton>
                  ) : (
                    <span className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                      Awaiting Payment
                    </span>
                  ),
              },
            ]}
            data={distributorQueueOrders}
            emptyMessage="No approved distributor purchase orders awaiting dispatch."
          />
        </TableCard>
      ) : (
        <>
          <FilterBar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search dispatch, order or customer..." />
            <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="text-sm font-medium text-slate-600">Status:</span>
            </div>
            <SelectFilter
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { label: 'Draft', value: 'Draft' },
                { label: 'Processing', value: 'Processing' },
                { label: 'Ready to Ship', value: 'Ready to Ship' },
                { label: 'Packed', value: 'Packed' },
                { label: 'Dispatched', value: 'Dispatched' },
                { label: 'In Transit', value: 'In Transit' },
                { label: 'Delivered', value: 'Delivered' },
                { label: 'Cancelled', value: 'Cancelled' },
              ]}
              placeholder="All Statuses"
            />
          </FilterBar>

          <TableCard>
            <DataTable
              columns={columns}
              data={filteredData}
              emptyMessage="No dispatch records found."
            />
          </TableCard>
        </>
      )}

      <Drawer open={!!selectedDispatch} onClose={() => setSelectedDispatch(null)} title="Dispatch Details">
        {selectedDispatch && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Dispatch Information</h3>
              <div className="space-y-2">
                <DrawerField label="Dispatch Number" value={<span className="font-semibold text-slate-900">{selectedDispatch.dispatchId}</span>} />
                <DrawerField label="Dispatch Date" value={formatDate(selectedDispatch.date)} />
                <DrawerField label="Dispatch Type" value={selectedDispatch.dispatchType || 'Outward Stock'} />
                <DrawerField label="Reference Number" value={selectedDispatch.orderId} />
                <DrawerField label="Customer / Destination" value={selectedDispatch.client} />
                {selectedDispatch.deliveryAddress && (
                  <DrawerField label="Delivery Address" value={selectedDispatch.deliveryAddress} />
                )}
                <DrawerField label="Source Warehouse" value={selectedDispatch.sourceWarehouse} />
                <DrawerField label="Status" value={
                  <div className="flex items-center gap-3">
                    <Badge variant={
                      (() => {
                        const st = (selectedDispatch.status || '').toUpperCase();
                        if (st === 'READY TO SHIP' || st === 'PENDING' || st === 'PROCESSING') return 'info';
                        if (st === 'PACKED') return 'purple';
                        if (st === 'DISPATCHED' || st === 'IN_TRANSIT' || st === 'IN TRANSIT') return 'warning';
                        if (st === 'DELIVERED' || st === 'SUCCESS') return 'success';
                        if (st === 'CANCELLED') return 'danger';
                        return 'neutral';
                      })()
                    }>
                      {selectedDispatch.status}
                    </Badge>
                    {(selectedDispatch.status || '').toUpperCase() !== 'SUCCESS' && (selectedDispatch.status || '').toUpperCase() !== 'DELIVERED' && (selectedDispatch.status || '').toUpperCase() !== 'CANCELLED' && (
                      <button 
                        onClick={() => {
                          const newStatus = (selectedDispatch.status || '').toUpperCase() === 'PENDING' ? 'IN_TRANSIT' : 'SUCCESS';
                          transportChallanService.updateDispatch(selectedDispatch.id, { status: newStatus }).then(() => {
                            setDispatches(dispatches.map(d => (d.id === selectedDispatch.id || d.dispatchId === selectedDispatch.dispatchId) ? { ...d, status: newStatus } : d));
                            setSelectedDispatch({ ...selectedDispatch, status: newStatus });
                          });
                        }}
                        className="text-xs font-medium text-violet-600 bg-violet-50 hover:bg-violet-100 px-2 py-1 rounded-md transition-colors"
                      >
                        Mark as { (selectedDispatch.status || '').toUpperCase() === 'PENDING' ? 'In Transit' : 'Success' }
                      </button>
                    )}
                  </div>
                } />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Product Details</h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="py-2 px-3 font-semibold text-slate-600">Product</th>
                      <th className="py-2 px-3 font-semibold text-slate-600">Available</th>
                      <th className="py-2 px-3 font-semibold text-slate-600 text-right">Dispatch Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregateProductsByName((selectedDispatch.products || []).map((p: any) => ({
                      productName: p.productName,
                      productCode: p.productCode,
                      batchNo: p.batchNo,
                      availableQty: Number(p.availableQty ?? p.quantity ?? p.qty ?? 0),
                      dispatchQty: Number(p.dispatchQty ?? p.quantity ?? p.qty ?? 0),
                      orderedQty: p.orderedQty,
                      batchAllocations: p.batchAllocations,
                    }))).map((p, i) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 px-3 text-slate-800">{p.productName}</td>
                        <td className="py-2 px-3 text-slate-600">{p.availableQty ?? '—'}</td>
                        <td className="py-2 px-3 text-slate-900 font-medium text-right">{p.dispatchQty ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Transport Information</h3>
              <div className="space-y-2">
                <DrawerField label="Transporter" value={selectedDispatch.transporter || '—'} />
                <DrawerField label="LR Number" value={<span className="font-mono text-slate-700 font-medium">{selectedDispatch.lrNumber || '—'}</span>} />
                <DrawerField label="Vehicle Number" value={selectedDispatch.vehicleNumber || '—'} />
                <DrawerField label="Driver Name" value={selectedDispatch.driverName || '—'} />
                <DrawerField label="Driver Mobile" value={selectedDispatch.driverMobile || '—'} />
                <DrawerField label="Expected Delivery Date" value={selectedDispatch.expectedDeliveryDate ? formatDate(selectedDispatch.expectedDeliveryDate) : '—'} />
                <DrawerField label="Transport Charges" value={`₹${(Number(selectedDispatch.transportCharges) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
                {selectedDispatch.remarks && <DrawerField label="Remarks" value={selectedDispatch.remarks} />}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Summary & Audit</h3>
              <div className="space-y-2">
                <DrawerField label="Total Items" value={selectedDispatch.totalItems} />
                <DrawerField label="Total Quantity" value={<span className="font-semibold text-slate-900">{selectedDispatch.totalQuantity}</span>} />
                {(() => {
                  const pricing = calculateOrderPricing(
                    (selectedDispatch.products || []).map((p: any) => ({
                      quantity: Number(p.dispatchQty ?? p.quantity ?? p.qty ?? 0),
                      rate: resolveProductRate(p.productCode, p.productName, p.rate ?? p.ptr),
                      scheme: p.scheme,
                    }))
                  );
                  const transportAmt = Number(selectedDispatch.transportCharges) || 0;
                  const computedTotal = Math.round((pricing.netAmount + transportAmt) * 100) / 100;
                  return (
                    <>
                      <DrawerField
                        label="Items Subtotal"
                        value={`₹${pricing.afterDiscount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      />
                      <DrawerField
                        label="GST (12%)"
                        value={`₹${pricing.gstAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      />
                      <DrawerField
                        label="Transport Charges"
                        value={`₹${transportAmt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      />
                      <DrawerField
                        label="Total Value"
                        value={<span className="font-semibold text-violet-700">₹{computedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}
                      />
                    </>
                  );
                })()}
                <DrawerField label="Created By" value={selectedDispatch.createdBy} />
                <DrawerField label="Created Date" value={selectedDispatch.createdDate} />
              </div>
            </div>

            <div className="pt-6 border-t border-slate-100 flex justify-end gap-3">
              <ActionButton variant="secondary" onClick={() => setSelectedDispatch(null)}>Close</ActionButton>
            </div>
          </div>
        )}
      </Drawer>

      {showCreateModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={handleBackdropClick}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-slate-900">
                Create Dispatch
              </h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-500 hover:text-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 mt-2 first:mt-0">
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Dispatch Information</h3>
              </div>
              
              <div>
                <label className="block text-sm font-medium mb-1">Dispatch Number</label>
                <input type="text" value={`DSP-${new Date().getFullYear()}-${String(dispatches.length + 1).padStart(4, '0')}`} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Dispatch Date *</label>
                <input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Dispatch Type *</label>
                <select value={dispatchType} onChange={e => handleDispatchTypeChange(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2">
                  <option value="">Select Dispatch Type</option>
                  <option value="Warehouse Transfer">Warehouse Transfer</option>
                  <option value="Outward Stock">Outward Stock</option>
                  <option value="Distributor Order">Distributor Order</option>
                </select>
              </div>

              {dispatchType === 'Warehouse Transfer' && (
                <div className="relative">
                  <label className="block text-sm font-medium mb-1 text-slate-700">Transfer Number *</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={referenceSearch}
                      onChange={(e) => {
                        setReferenceSearch(e.target.value);
                        setShowReferenceDropdown(true);
                      }}
                      onFocus={() => setShowReferenceDropdown(true)}
                      placeholder="Search Transfer Number..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-violet-400"
                    />
                    <ChevronDown
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                      onClick={() => setShowReferenceDropdown(!showReferenceDropdown)}
                    />
                  </div>
                  {showReferenceDropdown && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setShowReferenceDropdown(false)} />
                      <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                        {allTransfers
                          .filter(t => 
                            (t.transferNo || '').toLowerCase().includes(referenceSearch.toLowerCase()) ||
                            (t.fromWarehouseName || '').toLowerCase().includes(referenceSearch.toLowerCase()) ||
                            (t.toWarehouseName || '').toLowerCase().includes(referenceSearch.toLowerCase())
                          )
                          .map((record) => (
                            <div
                              key={record.id}
                              className="px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700 flex items-center justify-between"
                              onClick={() => handleReferenceSelect(record)}
                            >
                              <div>
                                <span className="font-medium text-slate-900">{record.transferNo}</span> - {record.fromWarehouseName} to {record.toWarehouseName}
                                <span className="text-xs text-slate-500 block">Date: {formatDate(record.date)} • {record.totalQuantity || record.itemsCount || 0} units</span>
                              </div>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ml-2 shrink-0 ${
                                record.status === 'Completed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                                record.status === 'In Transit' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                                record.status === 'Dispatched' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
                                record.status === 'Cancelled' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                                'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}>
                                {record.status || 'Active'}
                              </span>
                            </div>
                          ))}
                        {allTransfers.filter(t => 
                          (t.transferNo || '').toLowerCase().includes(referenceSearch.toLowerCase()) ||
                          (t.fromWarehouseName || '').toLowerCase().includes(referenceSearch.toLowerCase()) ||
                          (t.toWarehouseName || '').toLowerCase().includes(referenceSearch.toLowerCase())
                        ).length === 0 && (
                          <div className="px-3 py-2 text-sm text-slate-500 italic">No transfers found</div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {dispatchType === 'Outward Stock' && (
                <div className="relative">
                  <label className="block text-sm font-medium mb-1 text-slate-700">Outward Number *</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={referenceSearch}
                      onChange={(e) => {
                        setReferenceSearch(e.target.value);
                        setShowReferenceDropdown(true);
                      }}
                      onFocus={() => setShowReferenceDropdown(true)}
                      placeholder="Search Outward Number..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-violet-400"
                    />
                    <ChevronDown
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                      onClick={() => setShowReferenceDropdown(!showReferenceDropdown)}
                    />
                  </div>
                  {showReferenceDropdown && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setShowReferenceDropdown(false)} />
                      <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                        {allOutwards
                          .filter(t => !['Completed', 'Cancelled'].includes(t.status))
                          .filter(t => !dispatches.some(d => d.orderId === t.dispatchNo))
                          .filter(t => (t.dispatchNo || '').toLowerCase().includes(referenceSearch.toLowerCase()))
                          .map((record) => (
                            <div
                              key={record.id}
                              className="px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700"
                              onClick={() => handleReferenceSelect(record)}
                            >
                              <span className="font-medium text-slate-900">{record.dispatchNo}</span> - {record.client}
                            </div>
                          ))}
                        {allOutwards.filter(t => !['Completed', 'Cancelled'].includes(t.status)).filter(t => !dispatches.some(d => d.orderId === t.dispatchNo)).filter(t => (t.dispatchNo || '').toLowerCase().includes(referenceSearch.toLowerCase())).length === 0 && (
                          <div className="px-3 py-2 text-sm text-slate-500 italic">No eligible outward records found</div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {dispatchType === 'Distributor Order' && (
                <div className="relative">
                  <label className="block text-sm font-medium mb-1 text-slate-700">Approved Distributor Order *</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={referenceSearch}
                      onChange={(e) => {
                        setReferenceSearch(e.target.value);
                        setShowReferenceDropdown(true);
                      }}
                      onFocus={() => setShowReferenceDropdown(true)}
                      placeholder="Search Order Number..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-violet-400"
                    />
                    <ChevronDown
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                      onClick={() => setShowReferenceDropdown(!showReferenceDropdown)}
                    />
                  </div>
                  {showReferenceDropdown && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setShowReferenceDropdown(false)} />
                      <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                        {allApprovedOrders
                          .filter(t => (t.orderNo || '').toLowerCase().includes(referenceSearch.toLowerCase()))
                          .map((record) => {
                              const outOfStock = isOrderOutOfStock(record);
                              return (
                              <div
                                key={record.id}
                                className={`px-3 py-2 text-sm rounded ${outOfStock ? 'opacity-60 cursor-not-allowed bg-slate-50' : 'hover:bg-slate-50 cursor-pointer text-slate-700'}`}
                                onClick={() => { if (!outOfStock) handleReferenceSelect(record); }}
                              >
                                <span className={`font-medium ${outOfStock ? 'text-slate-500' : 'text-slate-900'}`}>{record.orderNo}</span> - {record.distributorName} {outOfStock && <span className="text-red-500 font-medium ml-2">(Out of Stock)</span>} <br />
                                <span className="text-xs text-slate-500">Date: {formatDate(record.date)}</span>
                              </div>
                            )})}
                        {allApprovedOrders.filter(t => (t.orderNo || '').toLowerCase().includes(referenceSearch.toLowerCase())).length === 0 && (
                          <div className="px-3 py-2 text-sm text-slate-500 italic">No approved orders found</div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {dispatchType === 'Warehouse Transfer' && selectedReference && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">Source Warehouse</label>
                    <input type="text" value={newWarehouse} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Destination Warehouse</label>
                    <input type="text" value={destinationWarehouse} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" />
                  </div>
                </>
              )}

              {dispatchType === 'Outward Stock' && selectedReference && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">Source Warehouse</label>
                    <input type="text" value={newWarehouse} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Customer / Client</label>
                    <input type="text" value={newCustomer} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium mb-1">Dispatch Address</label>
                    <input
                      type="text"
                      value={dispatchAddress}
                      onChange={e => setDispatchAddress(e.target.value)}
                      placeholder="Enter delivery / dispatch address..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800 focus:outline-none focus:border-violet-400"
                    />
                  </div>
                </>
              )}

              {dispatchType === 'Distributor Order' && selectedReference && (
                <>
                  <div className="relative">
                    <label className="block text-sm font-medium mb-1 text-slate-700">Source Warehouse *</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={eligibleWarehouseSearch || newWarehouse}
                        onChange={(e) => {
                          setEligibleWarehouseSearch(e.target.value);
                          setShowEligibleWarehouseDropdown(true);
                          if (e.target.value === '') setNewWarehouse('');
                        }}
                        onFocus={() => setShowEligibleWarehouseDropdown(true)}
                        placeholder="Select Warehouse..."
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-violet-400"
                      />
                      <ChevronDown
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                        onClick={() => setShowEligibleWarehouseDropdown(!showEligibleWarehouseDropdown)}
                      />
                    </div>
                    {showEligibleWarehouseDropdown && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setShowEligibleWarehouseDropdown(false)} />
                        <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                          {eligibleWarehouses
                            .filter(w => (w.name || '').toLowerCase().includes(eligibleWarehouseSearch.toLowerCase()))
                            .map((w) => (
                              <div
                                key={w.id}
                                className="px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700"
                                onClick={() => handleWarehouseSelect(w)}
                              >
                                {w.name}
                              </div>
                            ))}
                          {eligibleWarehouses.filter(w => (w.name || '').toLowerCase().includes(eligibleWarehouseSearch.toLowerCase())).length === 0 && (
                            <div className="px-3 py-2 text-sm text-slate-500 italic">No valid warehouse found</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Distributor</label>
                    <input type="text" value={newCustomer} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Delivery Address</label>
                    <input
                      type="text"
                      value={dispatchAddress}
                      onChange={e => setDispatchAddress(e.target.value)}
                      placeholder="Enter delivery address..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800 focus:outline-none focus:border-violet-400"
                    />
                  </div>
                </>
              )}

              <div className="md:col-span-2 mt-4">
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Product Details</h3>
                
                {selectedReference && (newProducts.length > 0 || (dispatchType === 'Warehouse Transfer' && availableInventory.length > 1)) ? (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="py-2 px-3 font-semibold text-slate-600">Product</th>
                          <th className="py-2 px-3 font-semibold text-slate-600 text-right">{dispatchType === 'Warehouse Transfer' ? 'Transfer Qty' : 'Available Qty'}</th>
                          <th className="py-2 px-3 font-semibold text-slate-600 text-right w-40">Dispatch Qty *</th>
                          <th className="py-2 px-3 font-semibold text-slate-600 w-16"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {newProducts.map((p, i) => (
                          <tr key={i} className="border-b border-slate-100 last:border-0">
                            <td className="py-2 px-3 text-slate-800">
                              <div>{p.productName}</div>
                              {p.orderedQty !== undefined && p.orderedQty > p.availableQty && (
                                <div className="text-xs text-amber-600 font-medium mt-0.5">
                                  Ordered: {p.orderedQty} • Dispatching available: {p.availableQty}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-600">{p.availableQty}</td>
                            <td className="py-2 px-3 text-right">
                              <input 
                                type="number" 
                                min="0"
                                max={p.availableQty}
                                value={p.dispatchQty}
                                onChange={e => {
                                  const val = Math.min(Number(e.target.value) || 0, p.availableQty);
                                  const updated = [...newProducts];
                                  updated[i].dispatchQty = val;
                                  setNewProducts(updated);
                                }}
                                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-right focus:outline-none focus:border-violet-400"
                              />
                            </td>
                            <td className="py-2 px-3 text-center">
                              <button onClick={() => {
                                const updated = newProducts.filter((_, idx) => idx !== i);
                                setNewProducts(updated);
                              }} className="text-red-500 hover:text-red-700 font-medium text-xs">Remove</button>
                            </td>
                          </tr>
                        ))}
                        {selectedReference && dispatchType === 'Warehouse Transfer' && newProducts.length === 0 && availableInventory.length > 0 && (
                          <tr className="border-b border-slate-100 last:border-0 bg-slate-50/50">
                            <td className="py-2 px-3">
                              <select 
                                className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-violet-400"
                                value={selectedInventoryId}
                                onChange={e => {
                                  setSelectedInventoryId(e.target.value);
                                  if (e.target.value) {
                                    const inv = availableInventory.find(i => i.id === e.target.value);
                                    if (inv) {
                                      setNewProducts(aggregateProductsByName([...newProducts, {
                                        productName: inv.productName,
                                        productCode: inv.productCode,
                                        batchNo: inv.batchNo,
                                        availableQty: inv.availableQty,
                                        dispatchQty: inv.availableQty,
                                        rate: resolveProductRate(inv.productCode, inv.productName, inv.ptr),
                                      }]));
                                      setSelectedInventoryId('');
                                    }
                                  }
                                }}
                              >
                                <option value="">Select Product...</option>
                                {availableInventory.filter(inv => !newProducts.some(np => np.batchNo === inv.batchNo && np.productName === inv.productName)).map(inv => (
                                  <option key={inv.id} value={inv.id}>
                                    {inv.productName}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3 text-right text-slate-400 italic">-</td>
                            <td className="py-2 px-3"></td>
                            <td className="py-2 px-3"></td>
                          </tr>
                        )}
                        <tr className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                          <td colSpan={1} className="py-2 px-3 text-right">Total Summary:</td>
                          <td className="py-2 px-3 text-right text-slate-500 font-normal">{autoCalculatedSummary.totalItems} Items</td>
                          <td className="py-2 px-3 text-right text-lg text-violet-700">{autoCalculatedSummary.totalQuantity}</td>
                          <td></td>
                        </tr>
                        <tr className="bg-slate-50/80 text-xs text-slate-600 border-t border-slate-100">
                          <td colSpan={4} className="py-2 px-3 text-right">
                            Items: <span className="font-medium text-slate-800">₹{autoCalculatedSummary.itemsValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            {' '}+ GST (12%): <span className="font-medium text-slate-800">₹{autoCalculatedSummary.gstAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            {autoCalculatedSummary.transportCharges > 0 && (
                              <> + Transport: <span className="font-medium text-slate-800">₹{autoCalculatedSummary.transportCharges.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></>
                            )}
                            {' '}• Total Value:{' '}
                            <span className="font-bold text-violet-700 text-sm">
                              ₹{autoCalculatedSummary.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-500 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50">
                    {dispatchType ? "Please select a reference number to load products." : "Please select a Dispatch Type to load reference records."}
                  </div>
                )}
              </div><div className="md:col-span-2 mt-4"><h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Transport Information</h3></div>
              <div className="relative">
                <label className="block text-sm font-medium mb-1">Transporter</label>
                <div className="relative">
                  <input
                    type="text"
                    value={newTransporter}
                    onChange={e => {
                      setNewTransporter(e.target.value);
                      setShowTransporterDropdown(true);
                    }}
                    onFocus={() => setShowTransporterDropdown(true)}
                    placeholder="Select or enter transporter..."
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 bg-white focus:outline-none focus:border-violet-400"
                  />
                  <ChevronDown
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                    onClick={() => setShowTransporterDropdown(!showTransporterDropdown)}
                  />
                </div>
                {showTransporterDropdown && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowTransporterDropdown(false)} />
                    <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                      {transporters
                        .filter(t => t.toLowerCase().includes((newTransporter || '').toLowerCase()))
                        .map(t => (
                          <div
                            key={t}
                            className="px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700"
                            onClick={() => {
                              setNewTransporter(t);
                              setShowTransporterDropdown(false);
                            }}
                          >
                            {t}
                          </div>
                        ))}
                      {(newTransporter || '').trim() !== '' &&
                        !transporters.some(t => t.toLowerCase() === newTransporter.trim().toLowerCase()) && (
                          <div
                            className="px-3 py-2 text-sm text-violet-600 font-medium hover:bg-violet-50 cursor-pointer rounded flex items-center gap-2"
                            onClick={() => {
                              const added = newTransporter.trim();
                              setTransporters(prev => [...prev, added]);
                              setNewTransporter(added);
                              setShowTransporterDropdown(false);
                            }}
                          >
                            <Plus className="w-4 h-4" /> Add "{newTransporter.trim()}"
                          </div>
                        )}
                    </div>
                  </>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">LR Number / Challan No</label>
                <input type="text" value={newLRNumber} onChange={e => setNewLRNumber(e.target.value)} placeholder="e.g. LR-2026-45896" className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-sm" />
              </div>
              <div className="relative">
                <label className="block text-sm font-medium mb-1">Vehicle Number</label>
                <div className="relative">
                  <input
                    type="text"
                    value={newVehicle}
                    onChange={e => {
                      setNewVehicle(e.target.value);
                      setShowVehicleDropdown(true);
                    }}
                    onFocus={() => setShowVehicleDropdown(true)}
                    placeholder="e.g. TS 09 EX 1234"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 bg-white focus:outline-none focus:border-violet-400"
                  />
                  <ChevronDown
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                    onClick={() => setShowVehicleDropdown(!showVehicleDropdown)}
                  />
                </div>
                {showVehicleDropdown && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowVehicleDropdown(false)} />
                    <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                      {knownVehicles
                        .filter(v => v.toLowerCase().includes((newVehicle || '').toLowerCase()))
                        .map(v => (
                          <div
                            key={v}
                            className="px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700"
                            onClick={() => {
                              setNewVehicle(v);
                              setShowVehicleDropdown(false);
                            }}
                          >
                            {v}
                          </div>
                        ))}
                      {(newVehicle || '').trim() !== '' &&
                        !knownVehicles.some(v => v.toLowerCase() === newVehicle.trim().toLowerCase()) && (
                          <div
                            className="px-3 py-2 text-sm text-violet-600 font-medium hover:bg-violet-50 cursor-pointer rounded flex items-center gap-2"
                            onClick={() => setShowVehicleDropdown(false)}
                          >
                            <Plus className="w-4 h-4" /> Add "{newVehicle.trim()}"
                          </div>
                        )}
                    </div>
                  </>
                )}
              </div>
              <div className="relative">
                <label className="block text-sm font-medium mb-1">Driver Name</label>
                <div className="relative">
                  <input 
                    type="text" 
                    value={newDriverName} 
                    onChange={e => {
                      const val = e.target.value.replace(/[^A-Za-z\s]/g, '');
                      setNewDriverName(val);
                      setShowDriverDropdown(true);
                    }}
                    onFocus={() => setShowDriverDropdown(true)}
                    placeholder="e.g. John Doe" 
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 bg-white focus:outline-none focus:border-violet-400" 
                  />
                  <ChevronDown
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                    onClick={() => setShowDriverDropdown(!showDriverDropdown)}
                  />
                </div>
                {showDriverDropdown && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowDriverDropdown(false)} />
                    <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 flex flex-col overflow-y-auto p-1">
                      {knownDrivers
                        .filter((d) => d.name.toLowerCase().includes((newDriverName || "").toLowerCase()))
                        .map((driver) => (
                          <div
                            key={driver.name}
                            className="px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700"
                            onClick={() => {
                              setNewDriverName(driver.name);
                              if (driver.mobile) setNewDriverMobile(driver.mobile);
                              setShowDriverDropdown(false);
                            }}
                          >
                            {driver.name}
                          </div>
                        ))}
                      {(newDriverName || "").trim() !== "" &&
                        !knownDrivers.some(
                          (d) => d.name.trim().toLowerCase() === (newDriverName || "").trim().toLowerCase()
                        ) && (
                          <div
                            className="px-3 py-2 text-sm text-violet-600 font-medium hover:bg-violet-50 cursor-pointer rounded flex items-center gap-2"
                            onClick={() => setShowDriverDropdown(false)}
                          >
                            <Plus className="w-4 h-4" /> Add "{newDriverName.trim()}"
                          </div>
                        )}
                    </div>
                  </>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Driver Mobile</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-medium">+91</span>
                  <input 
                    type="text" 
                    value={newDriverMobile} 
                    onChange={e => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setNewDriverMobile(val);
                    }} 
                    placeholder="9876543210" 
                    className="w-full border border-slate-200 rounded-lg pl-12 pr-3 py-2" 
                    maxLength={10}
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Expected Delivery Date</label>
                <input
                  type="date"
                  value={newExpectedDeliveryDate}
                  onChange={e => setNewExpectedDeliveryDate(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Transport Charges (₹)</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-medium">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newTransportCharges}
                    onChange={e => setNewTransportCharges(e.target.value)}
                    placeholder="0.00"
                    className="w-full border border-slate-200 rounded-lg pl-7 pr-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Dispatch Status</label>
                <select
                  value={newStatus}
                  onChange={e => setNewStatus(e.target.value as Dispatch['status'])}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="Draft">Draft</option>
                  <option value="Processing">Processing</option>
                  <option value="Ready to Ship">Ready to Ship</option>
                  <option value="Packed">Packed</option>
                  <option value="Dispatched">Dispatched</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Remarks</label>
                <textarea value={newRemarks} onChange={e => setNewRemarks(e.target.value)} placeholder="Optional (Max 250 characters)" maxLength={250} className="w-full border border-slate-200 rounded-lg px-3 py-2 h-20 resize-none"></textarea>
              </div>
              <div className="md:col-span-2 bg-slate-50 p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 mt-2">
                <div>
                  <span className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
                    Total Items
                  </span>
                  <span className="text-lg font-bold text-slate-900">
                    {autoCalculatedSummary.totalItems}
                  </span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
                    Total Quantity
                  </span>
                  <span className="text-lg font-bold text-slate-900">
                    {autoCalculatedSummary.totalQuantity.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
                    Total Value
                  </span>
                  <div className="flex flex-col">
                    <span className="text-lg font-bold text-violet-700">
                      ₹{autoCalculatedSummary.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      (Items: ₹{autoCalculatedSummary.itemsValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} + GST: ₹{autoCalculatedSummary.gstAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      {autoCalculatedSummary.transportCharges > 0 ? ` + Transport: ₹${autoCalculatedSummary.transportCharges.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-slate-200">
              <ActionButton variant="secondary" onClick={() => setShowCreateModal(false)}>Cancel</ActionButton>
              <ActionButton onClick={handleSaveDispatch}>Save Dispatch</ActionButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}