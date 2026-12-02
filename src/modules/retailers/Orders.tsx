import { useState, useMemo, useRef, useEffect } from 'react';
import { Search, Plus, Trash2, Download, Eye, FileText, Filter, Edit, ChevronDown, CreditCard } from 'lucide-react';
import RetailerPaymentModal, { type PaymentTarget } from './components/RetailerPaymentModal';
import { calculateOrderPricing } from '../../utils/orderPricing';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { generatePurchaseOrderPdf } from '../../documents/generators/pdfGenerator';
import { distributorStockService, type DistributorStockRecord } from '../../services/distributorStockService';
import { retailerOrderService, type RetailerOrderRecord } from '../../services/retailerOrderService';
import { productService, type Product as MasterProduct } from '../../services/productService';
import { schemeService, type SchemeMaster } from '../../services/schemeService';
import authService from '../../services/authService';
import { retailerMasterService, type RetailerMasterRecord } from '../../services/retailerMasterService';

import {
  PageHeader, FilterBar, SearchInput, SelectFilter, ActionButton,
  TableCard, DataTable, Badge, Drawer, DrawerField, type Column, type BadgeVariant
} from './components/shared';

type OrderStatus =
  | 'Draft'
  | 'Pending'
  | 'Approved'
  | 'Dispatched'
  | 'Invoice Generated'
  | 'Rejected'
  | 'Processing'
  | 'Partially Fulfilled'
  | 'Fulfilled'
  | 'Cancelled';

interface OrderItem {
  productId?: number;
  productCode: string;
  productName: string;
  packType: string;
  ptr: number;
  scheme: string;
  quantity: number;
  amount: number;
}

interface RetailerOrderRow {
  id: string;
  orderNo: string;
  retailerId?: number | string;
  retailerName: string;
  retailerCode: string;
  distributorName: string;
  distributorCode: string;
  date: string;
  expectedDeliveryDate: string;
  status: OrderStatus;
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';
  paidAmount: number;
  items: OrderItem[];
  deliveryLocation: string;
  remarks: string;
}

interface SelectableProduct {
  productId: number;
  productCode: string;
  productName: string;
  packType: string;
  manufacturer: string;
  composition: string;
  mrp: number;
  ptr: number;
  availableStock: number;
  schemeAvailable: string;
  linkedDistributorCode: string;
  linkedDistributorName: string;
}

interface SchemeLike extends Partial<SchemeMaster> {
  applicableTo?: string;
  applicableSelection?: string;
}

const formatCurrency = (amount: number) =>
  `₹ ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getDDMMYYYY = (date: Date) => {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}-${m}-${y}`;
};

const formatApiDateToDisplay = (isoOrDate?: string) => {
  if (!isoOrDate) return getDDMMYYYY(new Date());
  if (/^\d{2}-\d{2}-\d{4}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return isoOrDate;
  return getDDMMYYYY(d);
};

const formatDateForInput = (ddmmyyyy: string) => {
  if (!ddmmyyyy || ddmmyyyy === 'Pending' || ddmmyyyy === '—') return '';
  const parts = ddmmyyyy.split('-');
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(ddmmyyyy)) return ddmmyyyy;
  return '';
};

const formatDateForDisplay = (yyyymmdd: string) => {
  if (!yyyymmdd) return 'Pending';
  const parts = yyyymmdd.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return yyyymmdd;
};

const isBeforeToday = (dateString: string) => {
  if (!dateString) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const selectedDate = new Date(dateString);
  return selectedDate < today;
};

const mapApiStatusToUi = (status?: string): OrderStatus => {
  const upper = String(status || '').trim().toUpperCase();
  switch (upper) {
    case 'DRAFT':
      return 'Draft';
    case 'APPROVED':
    case 'PARTIALLY_PAID':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'PROCESSING':
      return 'Processing';
    case 'PARTIALLY_FULFILLED':
      return 'Partially Fulfilled';
    case 'DISPATCHED':
      return 'Dispatched';
    case 'INVOICE GENERATED':
    case 'INVOICED':
      return 'Invoice Generated';
    case 'FULFILLED':
    case 'DELIVERED':
    case 'COMPLETED':
      return 'Fulfilled';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return 'Pending';
  }
};

const mapApiPaymentStatusToUi = (status?: string): 'Unpaid' | 'Partially Paid' | 'Paid' => {
  const upper = String(status || '').trim().toUpperCase();
  if (upper === 'PAID' || upper === 'COMPLETED') return 'Paid';
  if (upper === 'PARTIALLY_PAID' || upper === 'PARTIAL') return 'Partially Paid';
  return 'Unpaid';
};

const mapRecordToOrderRow = (rec: RetailerOrderRecord): RetailerOrderRow => ({
  id: String(rec.id),
  orderNo: rec.orderNumber || `RET-ORD-${rec.id}`,
  retailerId: rec.retailerId || rec.retailer?.id,
  retailerName: rec.retailer?.name || 'Retailer',
  retailerCode: rec.retailer?.code || '',
  distributorName: rec.stockist?.name || 'Linked Distributor',
  distributorCode: rec.stockist?.code || '',
  date: formatApiDateToDisplay(rec.orderDate || rec.createdAt),
  expectedDeliveryDate: rec.expectedDeliveryDate || 'Pending',
  status: mapApiStatusToUi(rec.status),
  paymentStatus: mapApiPaymentStatusToUi(rec.paymentStatus),
  paidAmount: Number(rec.paidAmount || 0),
  deliveryLocation: rec.deliveryAddress || rec.retailer?.address || '',
  remarks: rec.remarks || '',
  items: Array.isArray(rec.orderItems)
    ? rec.orderItems.map((i) => ({
        productId: i.productId,
        productCode: i.product?.code || `PRD-${i.productId}`,
        productName: i.product?.name || 'Product',
        packType: 'Standard Pack',
        ptr: Number(i.rate || 0),
        scheme: 'No Scheme',
        quantity: Number(i.quantity || 0),
        amount: Number(i.amount || 0),
      }))
    : [],
});

export default function Orders() {
  const [currentUser, setCurrentUser] = useState(() => authService.getCurrentUser());
  const [orders, setOrders] = useState<RetailerOrderRow[]>([]);
  const [retailersList, setRetailersList] = useState<RetailerMasterRecord[]>(() =>
    retailerMasterService.getAll()
  );
  const [products, setProducts] = useState<SelectableProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const productSearchRef = useRef<HTMLInputElement>(null);

  const [viewOrder, setViewOrder] = useState<RetailerOrderRow | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [deleteOrder, setDeleteOrder] = useState<RetailerOrderRow | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);

  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [newOrderItems, setNewOrderItems] = useState<OrderItem[]>([]);
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [remarks, setRemarks] = useState('');

  const [productSearch, setProductSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<SelectableProduct | null>(null);
  const [orderQuantity, setOrderQuantity] = useState<number | string>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Validation States
  const [deliveryDateError, setDeliveryDateError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [productError, setProductError] = useState('');
  const [quantityError, setQuantityError] = useState('');
  const [submitError, setSubmitError] = useState('');

  const findMatchedRetailer = (
    user: ReturnType<typeof authService.getCurrentUser>,
    list: RetailerMasterRecord[]
  ) => {
    if (!user) return undefined;
    const uCode = (user.linkedRetailerCode || user.employeeCode || '').trim().toLowerCase();
    const uEmail = (user.email || '').trim().toLowerCase();
    const uMobile = (user.mobile || '').trim();
    const uName = (user.fullName || '').trim().toLowerCase();

    return list.find(
      (r) =>
        (uCode && r.code?.toLowerCase() === uCode) ||
        (uEmail && r.emailAddress?.toLowerCase() === uEmail) ||
        (uMobile && r.mobileNumber && r.mobileNumber === uMobile) ||
        (uName && r.name?.toLowerCase() === uName)
    );
  };

  const matchedRetailer = useMemo(
    () => findMatchedRetailer(currentUser, retailersList),
    [currentUser, retailersList]
  );

  const loggedInRetailer = useMemo(() => {
    const assigned = matchedRetailer?.assignedDistributors?.[0];
    return {
      name: matchedRetailer?.name || currentUser?.fullName || 'Retailer',
      code: matchedRetailer?.code || currentUser?.linkedRetailerCode || '',
      address: currentUser?.address || matchedRetailer?.address || '',
      linkedDistributorCode: assigned?.code || '',
      linkedDistributorName: assigned?.name || 'Linked Distributor',
    };
  }, [matchedRetailer, currentUser]);

  const reloadOrdersAndProducts = async () => {
    try {
      const [apiOrders, dbProducts, distStockRows, schemes] = await Promise.all([
        retailerOrderService.getRetailerOrders(),
        productService.loadProducts(),
        distributorStockService.loadDistributorStock().catch(() => [] as DistributorStockRecord[]),
        schemeService.getAll().catch(() => [] as SchemeMaster[]),
      ]);

      setOrders(Array.isArray(apiOrders) ? apiOrders.map(mapRecordToOrderRow) : []);

      const stockByCode = new Map<string, DistributorStockRecord>();
      for (const ds of distStockRows) {
        const key = (ds.productCode || '').trim().toUpperCase();
        if (key) stockByCode.set(key, ds);
      }

      const defaultDistCode = distStockRows[0]?.stockistCode || loggedInRetailer.linkedDistributorCode;
      const defaultDistName = distStockRows[0]?.stockistName || loggedInRetailer.linkedDistributorName;

      const mappedProducts: SelectableProduct[] = (dbProducts || [])
        .filter((p: MasterProduct) => p.status === 'Active')
        .map((p: MasterProduct) => {
          const codeKey = (p.code || '').trim().toUpperCase();
          const distStock = stockByCode.get(codeKey);
          const availQty = Math.max(0, Number(distStock?.availableQty || 0));

          const activeScheme = (schemes as SchemeLike[]).find((s) => {
            if (s.status && s.status !== 'Active') return false;
            if (s.productId !== undefined && Number(s.productId) === Number(p.id)) return true;
            if (s.applicableTo === 'All Products') return true;
            if (s.applicableTo === 'Product' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(p.code)) return true;
            if (s.applicableTo === 'Category' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(p.category)) return true;
            return false;
          });

          let schemeLabel = p.scheme && p.scheme !== 'No Scheme' ? p.scheme : 'No Scheme';
          if (activeScheme) {
            if (activeScheme.buyQty && activeScheme.freeQty) {
              schemeLabel = `${activeScheme.buyQty}+${activeScheme.freeQty} Free`;
            } else if (activeScheme.name) {
              schemeLabel = activeScheme.name;
            }
          }

          return {
            productId: Number(p.id),
            productCode: p.code,
            productName: p.name,
            packType: p.packingType ? `${p.packingType} (${p.unitsPerPack || 1}s)` : 'Standard Pack',
            manufacturer: p.manufacturer || 'Unknown',
            composition: p.composition || '',
            mrp: Number(p.mrp) || 0,
            ptr: Number(p.ptr) || 0,
            availableStock: availQty,
            schemeAvailable: schemeLabel,
            linkedDistributorCode: distStock?.stockistCode || defaultDistCode,
            linkedDistributorName: distStock?.stockistName || defaultDistName,
          };
        });

      setProducts(mappedProducts);
    } catch {
      // keep existing state cleanly
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      retailerOrderService.getRetailerOrders(),
      productService.loadProducts(),
      distributorStockService.loadDistributorStock().catch(() => [] as DistributorStockRecord[]),
      schemeService.getAll().catch(() => [] as SchemeMaster[]),
      retailerMasterService.fetchFromApi().catch(() => [] as RetailerMasterRecord[]),
    ])
      .then(([apiOrders, dbProducts, distStockRows, schemes, masters]) => {
        if (cancelled) return;
        setOrders(Array.isArray(apiOrders) ? apiOrders.map(mapRecordToOrderRow) : []);
        if (Array.isArray(masters) && masters.length > 0) setRetailersList(masters);

        const stockByCode = new Map<string, DistributorStockRecord>();
        for (const ds of distStockRows) {
          const key = (ds.productCode || '').trim().toUpperCase();
          if (key) stockByCode.set(key, ds);
        }

        const defaultDistCode = distStockRows[0]?.stockistCode || '';
        const defaultDistName = distStockRows[0]?.stockistName || 'Linked Distributor';

        const mappedProducts: SelectableProduct[] = (dbProducts || [])
          .filter((p: MasterProduct) => p.status === 'Active')
          .map((p: MasterProduct) => {
            const codeKey = (p.code || '').trim().toUpperCase();
            const distStock = stockByCode.get(codeKey);
            const availQty = Math.max(0, Number(distStock?.availableQty || 0));

            const activeScheme = (schemes as SchemeLike[]).find((s) => {
              if (s.status && s.status !== 'Active') return false;
              if (s.productId !== undefined && Number(s.productId) === Number(p.id)) return true;
              if (s.applicableTo === 'All Products') return true;
              if (s.applicableTo === 'Product' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(p.code)) return true;
              if (s.applicableTo === 'Category' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(p.category)) return true;
              return false;
            });

            let schemeLabel = p.scheme && p.scheme !== 'No Scheme' ? p.scheme : 'No Scheme';
            if (activeScheme) {
              if (activeScheme.buyQty && activeScheme.freeQty) {
                schemeLabel = `${activeScheme.buyQty}+${activeScheme.freeQty} Free`;
              } else if (activeScheme.name) {
                schemeLabel = activeScheme.name;
              }
            }

            return {
              productId: Number(p.id),
              productCode: p.code,
              productName: p.name,
              packType: p.packingType ? `${p.packingType} (${p.unitsPerPack || 1}s)` : 'Standard Pack',
              manufacturer: p.manufacturer || 'Unknown',
              composition: p.composition || '',
              mrp: Number(p.mrp) || 0,
              ptr: Number(p.ptr) || 0,
              availableStock: availQty,
              schemeAvailable: schemeLabel,
              linkedDistributorCode: distStock?.stockistCode || defaultDistCode,
              linkedDistributorName: distStock?.stockistName || defaultDistName,
            };
          });

        setProducts(mappedProducts);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    authService.refreshCurrentUser().then((refreshed) => {
      if (!cancelled && refreshed) setCurrentUser(refreshed);
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const resetForm = () => {
    setIsCreateOpen(false);
    setEditingOrderId(null);
    setNewOrderItems([]);
    setDeliveryLocation('');
    setExpectedDate('');
    setRemarks('');
    setSelectedProduct(null);
    setProductSearch('');
    setOrderQuantity(1);
    setDeliveryDateError('');
    setAddressError('');
    setRemarksError('');
    setProductError('');
    setQuantityError('');
    setSubmitError('');
  };

  const handleOpenCreateModal = () => {
    resetForm();
    const initialAddr = loggedInRetailer.address || '';
    setDeliveryLocation(initialAddr);
    setIsCreateOpen(true);

    if (!initialAddr) {
      Promise.all([
        authService.refreshCurrentUser().catch(() => null),
        retailerMasterService.fetchFromApi().catch(() => [] as RetailerMasterRecord[]),
      ]).then(([refreshedUser, loadedRets]) => {
        if (refreshedUser) setCurrentUser(refreshedUser);
        if (Array.isArray(loadedRets) && loadedRets.length > 0) setRetailersList(loadedRets);
        const userToMatch = refreshedUser || currentUser;
        const matched = findMatchedRetailer(userToMatch, loadedRets);
        const resolvedAddr = userToMatch?.address || matched?.address || '';
        if (resolvedAddr) {
          setDeliveryLocation((prev) => prev || resolvedAddr);
        }
      });
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCreateOpen) {
        resetForm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const visibleOrders = useMemo(() => {
    return orders.filter((item) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        (item.orderNo || '').toLowerCase().includes(q) ||
        (item.distributorName || '').toLowerCase().includes(q);
      const matchStatus = !statusFilter || item.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [orders, search, statusFilter]);

  const getOrderSummary = (items: OrderItem[]) => {
    const pricing = calculateOrderPricing(items);
    return {
      totalItems: items.length,
      grossAmount: pricing.grossAmount,
      schemeDiscount: pricing.schemeDiscount,
      gst: pricing.gstAmount,
      netAmount: pricing.netAmount,
    };
  };

  const handleExportExcel = () => {
    const exportData = visibleOrders.map((row) => ({
      'Order No': row.orderNo,
      'Order Date': row.date,
      'Linked Distributor': row.distributorName,
      'Total Items': row.items.length,
      'Order Value': getOrderSummary(row.items).netAmount,
      'Expected Delivery': row.expectedDeliveryDate,
      Status: row.status,
      'Payment Status': row.paymentStatus,
    }));
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'RetailerOrders');
    XLSX.writeFile(workbook, `retailer_orders_${getDDMMYYYY(new Date()).replace(/-/g, '')}.xlsx`);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const headers = ['Order No', 'Order Date', 'Linked Distributor', 'Total Items', 'Order Value', 'Expected Delivery', 'Status'];
    const csvContent = [
      headers.join(','),
      ...visibleOrders.map((row) =>
        [
          `"${row.orderNo}"`,
          `"${row.date}"`,
          `"${row.distributorName}"`,
          row.items.length,
          row.items.reduce((sum, i) => sum + i.amount, 0),
          `"${row.expectedDeliveryDate}"`,
          `"${row.status}"`,
        ].join(',')
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `retailer_orders_${getDDMMYYYY(new Date()).replace(/-/g, '')}.csv`;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Retailer Orders Export', 14, 15);
    doc.setFontSize(10);
    doc.text(`Generated on: ${getDDMMYYYY(new Date())}`, 14, 22);

    autoTable(doc, {
      startY: 30,
      head: [['Order No', 'Date', 'Total Items', 'Order Value', 'Expected Delivery', 'Status']],
      body: visibleOrders.map((row) => [
        row.orderNo,
        row.date,
        row.items.length,
        formatCurrency(row.items.reduce((sum, i) => sum + i.amount, 0)),
        row.expectedDeliveryDate,
        row.status,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [22, 60, 120] },
    });
    doc.save(`retailer_orders_${getDDMMYYYY(new Date()).replace(/-/g, '')}.pdf`);
    setShowExportMenu(false);
  };

  const handleEditOrder = (order: RetailerOrderRow) => {
    setEditingOrderId(order.id);
    setNewOrderItems(order.items);
    setDeliveryLocation(order.deliveryLocation || loggedInRetailer.address || '');
    setExpectedDate(formatDateForInput(order.expectedDeliveryDate));
    setRemarks(order.remarks || '');
    setSubmitError('');
    setIsCreateOpen(true);
  };

  const confirmDeleteOrder = async () => {
    if (!deleteOrder) return;
    await retailerOrderService.deleteRetailerOrder(deleteOrder.id);
    setDeleteOrder(null);
    await reloadOrdersAndProducts();
  };

  const handleSubmitDraftOrder = async (order: RetailerOrderRow) => {
    await retailerOrderService.updateRetailerOrderStrict(order.id, { status: 'PENDING' });
    setViewOrder(null);
    await reloadOrdersAndProducts();
  };

  const handleDownloadPO = (order: RetailerOrderRow) => {
    generatePurchaseOrderPdf({
      orderNo: order.orderNo,
      date: order.date,
      expectedDeliveryDate: order.expectedDeliveryDate,
      distributorName: order.distributorName,
      distributorCode: order.distributorCode,
      deliveryLocation: order.deliveryLocation,
      remarks: order.remarks,
      items: order.items,
    });
  };

  const handleRemoveProduct = (index: number) => {
    setNewOrderItems(newOrderItems.filter((_, i) => i !== index));
    if (newOrderItems.length === 1) {
      setProductError('');
    }
  };

  const handleAddProduct = () => {
    if (!selectedProduct) {
      if (productSearch) {
        setProductError('Please select a product from the search results.');
      }
      return;
    }

    const qtyNum = typeof orderQuantity === 'string' ? parseInt(orderQuantity, 10) : orderQuantity;

    if (!qtyNum || isNaN(qtyNum) || qtyNum <= 0) {
      setQuantityError('Quantity must be greater than zero.');
      return;
    }

    if (qtyNum > selectedProduct.availableStock) {
      setQuantityError(
        `Quantity cannot exceed linked distributor stock (${selectedProduct.availableStock}).`
      );
      return;
    }

    setQuantityError('');
    setProductError('');

    const existingIndex = newOrderItems.findIndex(
      (i) => i.productCode === selectedProduct.productCode
    );

    if (existingIndex >= 0) {
      const updatedItems = [...newOrderItems];
      const newQty = updatedItems[existingIndex].quantity + qtyNum;
      if (newQty > selectedProduct.availableStock) {
        setQuantityError(
          `Total quantity (${newQty}) exceeds linked distributor stock (${selectedProduct.availableStock}).`
        );
        return;
      }
      updatedItems[existingIndex] = {
        ...updatedItems[existingIndex],
        quantity: newQty,
        amount: newQty * selectedProduct.ptr,
      };
      setNewOrderItems(updatedItems);
    } else {
      setNewOrderItems([
        ...newOrderItems,
        {
          productId: selectedProduct.productId,
          productCode: selectedProduct.productCode,
          productName: selectedProduct.productName,
          packType: selectedProduct.packType,
          ptr: selectedProduct.ptr,
          scheme: selectedProduct.schemeAvailable,
          quantity: qtyNum,
          amount: selectedProduct.ptr * qtyNum,
        },
      ]);
    }

    setSelectedProduct(null);
    setProductSearch('');
    setOrderQuantity(1);

    setTimeout(() => {
      productSearchRef.current?.focus();
    }, 0);
  };

  const validateForm = () => {
    let isValid = true;

    if (!expectedDate) {
      setDeliveryDateError('Expected Delivery Date is required.');
      isValid = false;
    } else if (isBeforeToday(expectedDate)) {
      setDeliveryDateError('Expected Delivery Date cannot be in the past.');
      isValid = false;
    } else {
      setDeliveryDateError('');
    }

    const trimmedAddress = deliveryLocation.trim();
    if (!trimmedAddress) {
      setAddressError('Delivery Address is required.');
      isValid = false;
    } else if (trimmedAddress.length < 3) {
      setAddressError('Delivery Address must be at least 3 characters.');
      isValid = false;
    } else if (trimmedAddress.length > 200) {
      setAddressError('Delivery Address cannot exceed 200 characters.');
      isValid = false;
    } else {
      setAddressError('');
    }

    const trimmedRemarks = remarks.trim();
    if (trimmedRemarks.length > 250) {
      setRemarksError('Remarks cannot exceed 250 characters.');
      isValid = false;
    } else {
      setRemarksError('');
    }

    if (newOrderItems.length === 0) {
      setProductError('At least one product must be added to the order.');
      isValid = false;
    } else {
      setProductError('');
    }

    return isValid;
  };

  const handleSaveOrder = async (status: 'Draft' | 'Pending') => {
    if (!validateForm() || isSubmitting) return;

    setSubmitError('');
    setIsSubmitting(true);

    try {
      const summary = getOrderSummary(newOrderItems);
      const formattedExpected = formatDateForDisplay(expectedDate) || 'Pending';
      const backendStatus = status === 'Draft' ? 'DRAFT' : 'PENDING';
      const payloadItems = newOrderItems.map((i) => ({
        productId: i.productId,
        productCode: i.productCode,
        productName: i.productName,
        quantity: i.quantity,
        rate: i.ptr,
        amount: i.amount,
      }));

      if (editingOrderId) {
        await retailerOrderService.updateRetailerOrderStrict(editingOrderId, {
          status: backendStatus,
          totalAmount: summary.netAmount,
          expectedDeliveryDate: formattedExpected,
          deliveryAddress: deliveryLocation.trim(),
          remarks: remarks.trim(),
          orderItems: payloadItems,
        } as Record<string, unknown>);
      } else {
        const timestamp = Date.now().toString();
        const orderNumber = `RET-ORD-${timestamp.slice(-6)}`;

        await retailerOrderService.createRetailerOrderStrict({
          orderNumber,
          distributorCode: loggedInRetailer.linkedDistributorCode || undefined,
          distributorName: loggedInRetailer.linkedDistributorName || undefined,
          expectedDeliveryDate: formattedExpected,
          deliveryAddress: deliveryLocation.trim(),
          remarks: remarks.trim(),
          totalAmount: summary.netAmount,
          status: backendStatus,
          orderItems: payloadItems,
        });
      }

      await reloadOrdersAndProducts();
      resetForm();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.productName.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.manufacturer.toLowerCase().includes(q) ||
        p.composition.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const getStatusBadgeVariant = (status: OrderStatus): BadgeVariant => {
    if (status === 'Approved' || status === 'Fulfilled') return 'success';
    if (status === 'Pending' || status === 'Processing' || status === 'Partially Fulfilled' || status === 'Dispatched' || status === 'Invoice Generated') return 'info';
    if (status === 'Draft') return 'warning';
    return 'danger';
  };

  const openOrderPaymentModal = (order: RetailerOrderRow) => {
    const netTotal = getOrderSummary(order.items).netAmount;
    setPaymentTarget({
      orderId: order.id,
      orderNo: order.orderNo,
      retailerId: order.retailerId,
      retailerCode: order.retailerCode || loggedInRetailer.code,
      retailerName: order.retailerName || loggedInRetailer.name,
      distributorName: order.distributorName,
      totalAmount: netTotal,
      paidAmount: order.paidAmount || 0,
    });
  };

  const canPayOrder = (row: RetailerOrderRow) =>
    ['Approved', 'Processing', 'Dispatched', 'Invoice Generated', 'Fulfilled'].includes(row.status) &&
    row.paymentStatus !== 'Paid';

  const columns: Column<RetailerOrderRow>[] = [
    { key: 'orderNo', label: 'Order No', render: (row) => <span className="font-semibold text-slate-900">{row.orderNo}</span> },
    { key: 'date', label: 'Order Date' },
    { key: 'expectedDeliveryDate', label: 'Expected Delivery' },
    { key: 'items', label: 'Total Items', render: (row) => `${row.items.length} Items` },
    {
      key: 'amount',
      label: 'Total Amount',
      render: (row) => <span className="font-semibold text-slate-900">{formatCurrency(getOrderSummary(row.items).netAmount)}</span>,
    },
    {
      key: 'paymentStatus',
      label: 'Payment',
      render: (row) => (
        <Badge variant={row.paymentStatus === 'Paid' ? 'success' : row.paymentStatus === 'Partially Paid' ? 'info' : 'warning'}>
          {row.paymentStatus}
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <Badge variant={getStatusBadgeVariant(row.status)}>{row.status}</Badge>,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewOrder(row)}
            className="text-slate-400 hover:text-[#163c78] transition-colors p-1"
            title="View Order Details"
          >
            <Eye className="w-4 h-4" />
          </button>
          {canPayOrder(row) && (
            <button
              type="button"
              onClick={() => openOrderPaymentModal(row)}
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors shadow-sm"
              title="Complete Payment"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Pay Now
            </button>
          )}
          {row.status === 'Draft' ? (
            <>
              <button
                type="button"
                onClick={() => handleEditOrder(row)}
                className="text-slate-400 hover:text-amber-600 transition-colors p-1"
                title="Edit Draft"
              >
                <Edit className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteOrder(row)}
                className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                title="Delete Draft"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleDownloadPO(row)}
              className="text-slate-400 hover:text-blue-600 transition-colors p-1"
              title="Download PO PDF"
            >
              <FileText className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const createSummary = getOrderSummary(newOrderItems);
  const viewSummary = viewOrder ? getOrderSummary(viewOrder.items) : null;

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Order Placement"
        subtitle="Create, submit, and track your purchase orders with your linked distributor."
        actions={
          <div className="flex items-center gap-3">
            <div className="relative" ref={exportMenuRef}>
              <ActionButton
                variant="secondary"
                icon={<Download className="w-4 h-4" />}
                onClick={() => setShowExportMenu(!showExportMenu)}
              >
                Export Orders
                <ChevronDown className="w-3 h-3 ml-1" />
              </ActionButton>
              {showExportMenu && (
                <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                  <div className="py-1">
                    <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">
                      Export Excel (.xlsx)
                    </button>
                    <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">
                      Export CSV (.csv)
                    </button>
                    <button onClick={handleExportPDF} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">
                      Export PDF (.pdf)
                    </button>
                  </div>
                </div>
              )}
            </div>
            <ActionButton icon={<Plus className="w-4 h-4" />} onClick={handleOpenCreateModal}>
              Create Order
            </ActionButton>
          </div>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search order no..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Draft', value: 'Draft' },
            { label: 'Pending', value: 'Pending' },
            { label: 'Approved', value: 'Approved' },
            { label: 'Processing', value: 'Processing' },
            { label: 'Partially Fulfilled', value: 'Partially Fulfilled' },
            { label: 'Fulfilled', value: 'Fulfilled' },
            { label: 'Rejected', value: 'Rejected' },
            { label: 'Cancelled', value: 'Cancelled' },
          ]}
          placeholder="All Status"
        />
      </FilterBar>

      <TableCard>
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading your orders...</div>
        ) : (
          <div className="[&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
            <DataTable
              columns={columns}
              data={visibleOrders}
              emptyMessage="No orders found."
            />
          </div>
        )}
      </TableCard>

      {/* --- View Drawer --- */}
      <Drawer open={!!viewOrder} onClose={() => setViewOrder(null)} title="Order Details">
        {viewOrder && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Order Information</h3>
              <div className="space-y-2">
                <DrawerField label="Order No" value={<span className="font-semibold text-slate-900">{viewOrder.orderNo}</span>} />
                <DrawerField label="Order Date" value={viewOrder.date} />
                <DrawerField label="Expected Delivery" value={viewOrder.expectedDeliveryDate} />
                <DrawerField label="Linked Distributor" value={viewOrder.distributorName} />
                <DrawerField label="Delivery Address" value={viewOrder.deliveryLocation || '—'} />
                <DrawerField
                  label="Status"
                  value={<Badge variant={getStatusBadgeVariant(viewOrder.status)}>{viewOrder.status}</Badge>}
                />
                {viewOrder.remarks && <DrawerField label="Remarks" value={viewOrder.remarks} />}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Ordered Products</h3>
              <div className="bg-slate-50 border border-slate-200 rounded-lg overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100/50 border-b border-slate-200 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Product</th>
                      <th className="px-4 py-3 font-semibold">Qty</th>
                      <th className="px-4 py-3 font-semibold">PTR</th>
                      <th className="px-4 py-3 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewOrder.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {item.productCode}
                          <div className="text-xs text-slate-500 font-normal">{item.productName}</div>
                        </td>
                        <td className="px-4 py-3 font-mono">{item.quantity}</td>
                        <td className="px-4 py-3">{formatCurrency(item.ptr)}</td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900">{formatCurrency(item.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Order Summary</h3>
              <div className="space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-100">
                <div className="flex justify-between text-sm text-slate-600">
                  <span>Gross Amount ({viewSummary?.totalItems} items)</span>
                  <span>{formatCurrency(viewSummary?.grossAmount || 0)}</span>
                </div>
                <div className="flex justify-between text-sm text-emerald-600">
                  <span>Scheme Discount</span>
                  <span>- {formatCurrency(viewSummary?.schemeDiscount || 0)}</span>
                </div>
                <div className="flex justify-between text-sm text-slate-600 pb-2 border-b border-slate-200">
                  <span>GST (Estimated 12%)</span>
                  <span>+ {formatCurrency(viewSummary?.gst || 0)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
                  <span>Grand Total</span>
                  <span>{formatCurrency(viewSummary?.netAmount || 0)}</span>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-slate-100 flex justify-end gap-3">
              {viewOrder.status === 'Draft' ? (
                <>
                  <ActionButton
                    variant="secondary"
                    onClick={() => {
                      setViewOrder(null);
                      handleEditOrder(viewOrder);
                    }}
                  >
                    Edit Order
                  </ActionButton>
                  <ActionButton onClick={() => handleSubmitDraftOrder(viewOrder)}>
                    Submit Order
                  </ActionButton>
                </>
              ) : (
                <>
                  {canPayOrder(viewOrder) && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetOrder = viewOrder;
                        setViewOrder(null);
                        openOrderPaymentModal(targetOrder);
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold flex items-center gap-1.5 shadow-sm"
                    >
                      <CreditCard className="w-4 h-4" />
                      Pay Now
                    </button>
                  )}
                  <ActionButton variant="secondary" onClick={() => setViewOrder(null)}>
                    Close
                  </ActionButton>
                </>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* --- Create / Edit Order Modal (Identical to Distributor Order Placement) --- */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={resetForm}>
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-slate-900">
                {editingOrderId ? 'Edit Order' : 'Create Order'}
              </h2>
              <button onClick={resetForm} className="text-slate-500 hover:text-slate-800">
                ✕
              </button>
            </div>

            {submitError && (
              <div className="mb-4 px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2 mt-2 first:mt-0">
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Order Information</h3>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Order No</label>
                <input
                  type="text"
                  value="Auto Generated"
                  disabled
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Order Date</label>
                <input
                  type="text"
                  value={getDDMMYYYY(new Date())}
                  disabled
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Expected Delivery Date *</label>
                <input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => {
                    setExpectedDate(e.target.value);
                    if (deliveryDateError) setDeliveryDateError('');
                  }}
                  className={`w-full border ${deliveryDateError ? 'border-red-400 focus:border-red-500' : 'border-slate-200 focus:border-violet-400'} rounded-lg px-3 py-2 focus:outline-none`}
                />
                {deliveryDateError && <p className="text-red-500 text-xs mt-1">{deliveryDateError}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Delivery Address *</label>
                <input
                  type="text"
                  value={deliveryLocation}
                  onChange={(e) => {
                    setDeliveryLocation(e.target.value);
                    if (addressError) setAddressError('');
                  }}
                  placeholder="Enter delivery address"
                  className={`w-full border ${addressError ? 'border-red-400 focus:border-red-500' : 'border-slate-200 focus:border-violet-400'} rounded-lg px-3 py-2 focus:outline-none`}
                />
                {addressError && <p className="text-red-500 text-xs mt-1">{addressError}</p>}
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => {
                    setRemarks(e.target.value);
                    if (remarksError) setRemarksError('');
                  }}
                  placeholder="Optional delivery instructions"
                  className={`w-full border ${remarksError ? 'border-red-400 focus:border-red-500' : 'border-slate-200 focus:border-violet-400'} rounded-lg px-3 py-2 focus:outline-none`}
                />
                {remarksError && <p className="text-red-500 text-xs mt-1">{remarksError}</p>}
              </div>

              <div className="md:col-span-2 mt-4 relative">
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Product Selection</h3>

                <div className="relative mb-4">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Search className="h-4 w-4 text-slate-400" />
                  </div>
                  <input
                    ref={productSearchRef}
                    type="text"
                    value={productSearch}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!selectedProduct && productSearch) {
                          setProductError('Please select a product from the search results.');
                        } else if (selectedProduct) {
                          handleAddProduct();
                        }
                      }
                    }}
                    onChange={(e) => {
                      setProductSearch(e.target.value);
                      setSelectedProduct(null);
                      if (productError) setProductError('');
                    }}
                    placeholder="Search products by name, code, manufacturer, or composition..."
                    className="w-full border border-slate-200 rounded-lg pl-10 pr-3 py-2 focus:outline-none focus:border-violet-400"
                  />
                  {productSearch && !selectedProduct && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setProductSearch('')} />
                      <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-80 flex flex-col overflow-y-auto">
                        {filteredProducts.map((p) => (
                          <div
                            key={p.productCode}
                            onClick={() => {
                              setSelectedProduct(p);
                              setProductSearch('');
                              setProductError('');
                            }}
                            className="px-4 py-3 text-sm hover:bg-slate-50 cursor-pointer border-b last:border-0 flex flex-col gap-1"
                          >
                            <div className="flex justify-between font-bold text-slate-900">
                              <span>
                                {p.productName} <span className="font-normal text-slate-500">({p.productCode})</span>
                              </span>
                              <span>PTR : {formatCurrency(p.ptr)}</span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {p.manufacturer} • {p.packType}
                            </div>
                            <div className="text-xs text-slate-500">MRP : {formatCurrency(p.mrp)}</div>
                            <div className="text-xs text-slate-500">
                              Available Qty ({p.linkedDistributorName}) : {p.availableStock} Units
                            </div>
                            <div className="text-xs font-medium">
                              Status :{' '}
                              <span
                                className={
                                  p.availableStock === 0
                                    ? 'text-red-500'
                                    : p.availableStock <= 50
                                    ? 'text-orange-500'
                                    : 'text-emerald-500'
                                }
                              >
                                {p.availableStock === 0 ? 'Out of Stock' : p.availableStock <= 50 ? 'Low Stock' : 'Available'}
                              </span>
                            </div>
                            <div className="text-xs font-medium text-indigo-600">
                              Scheme : {p.schemeAvailable !== 'No Scheme' ? p.schemeAvailable : 'No Active Scheme'}
                            </div>
                          </div>
                        ))}
                        {filteredProducts.length === 0 && (
                          <div className="px-4 py-3 text-sm text-slate-500 text-center">
                            No products found matching your search.
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {selectedProduct && (
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="md:col-span-4 font-semibold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  {selectedProduct.productName} ({selectedProduct.productCode})
                  <div className="text-xs font-normal text-slate-500 mt-1">
                    {selectedProduct.manufacturer} | {selectedProduct.packType} | {selectedProduct.linkedDistributorName}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">PTR Rate</label>
                  <div className="font-medium text-slate-900">{formatCurrency(selectedProduct.ptr)}</div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Available Stock</label>
                  <div className="font-medium text-slate-900">{selectedProduct.availableStock} Units</div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Active Scheme</label>
                  <div className="font-medium text-emerald-600">{selectedProduct.schemeAvailable}</div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Line Amount</label>
                  <div className="font-medium text-[#163c78]">
                    {formatCurrency(selectedProduct.ptr * (typeof orderQuantity === 'number' ? orderQuantity : 1))}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Order Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    value={orderQuantity}
                    onKeyDown={(e) => {
                      if (['-', '+', '.', 'e', 'E'].includes(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, '');
                      setOrderQuantity(val ? parseInt(val, 10) : '');
                      if (quantityError) setQuantityError('');
                    }}
                    className={`w-full border ${quantityError ? 'border-red-400 focus:border-red-500' : 'border-slate-300 focus:border-violet-500'} rounded-lg px-3 py-2 bg-white focus:outline-none`}
                  />
                  {quantityError && <p className="text-red-500 text-xs mt-1">{quantityError}</p>}
                </div>
                <div className="md:col-span-2 flex items-end">
                  <ActionButton onClick={handleAddProduct} className="w-full justify-center py-2">
                    Add Product to Order
                  </ActionButton>
                </div>
              </div>
            )}

            {newOrderItems.length > 0 && (
              <div className="mt-4 border border-slate-200 rounded-xl overflow-hidden mb-6">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Product</th>
                      <th className="px-4 py-2">Qty</th>
                      <th className="px-4 py-2 text-right">Amount</th>
                      <th className="px-4 py-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {newOrderItems.map((item, index) => (
                      <tr key={index}>
                        <td className="px-4 py-2 font-medium">{item.productName}</td>
                        <td className="px-4 py-2 font-mono">{item.quantity}</td>
                        <td className="px-4 py-2 text-right font-medium">{formatCurrency(item.amount)}</td>
                        <td className="px-4 py-2 text-center">
                          <button onClick={() => handleRemoveProduct(index)} className="text-rose-500 hover:text-rose-700">
                            <Trash2 className="w-4 h-4 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {productError && <p className="text-red-500 text-sm font-medium mb-4 text-center">{productError}</p>}

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex flex-col gap-2 mb-6">
              <div className="flex justify-between text-sm text-slate-600">
                <span>Subtotal ({createSummary.totalItems} items)</span>
                <span>{formatCurrency(createSummary.grossAmount)}</span>
              </div>
              <div className="flex justify-between text-sm text-emerald-600">
                <span>Scheme Discount</span>
                <span>- {formatCurrency(createSummary.schemeDiscount)}</span>
              </div>
              <div className="flex justify-between text-sm text-slate-600 pb-2 border-b">
                <span>GST (12%)</span>
                <span>+ {formatCurrency(createSummary.gst)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-slate-900">
                <span>Grand Total</span>
                <span>{formatCurrency(createSummary.netAmount)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <ActionButton variant="secondary" onClick={resetForm} disabled={isSubmitting}>
                Cancel
              </ActionButton>
              <ActionButton variant="secondary" onClick={() => handleSaveOrder('Draft')} disabled={isSubmitting}>
                Save Draft
              </ActionButton>
              <ActionButton onClick={() => handleSaveOrder('Pending')} disabled={isSubmitting}>
                {isSubmitting ? 'Submitting...' : 'Submit Order'}
              </ActionButton>
            </div>
          </div>
        </div>
      )}

      {deleteOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-xl">
            <h4 className="text-lg font-bold text-slate-900 mb-2">Delete Order Confirmation</h4>
            <p className="text-sm text-slate-500 mb-6">
              Are you sure you want to permanently delete draft order {deleteOrder.orderNo}?
            </p>
            <div className="flex justify-end gap-3">
              <ActionButton variant="secondary" onClick={() => setDeleteOrder(null)}>
                Cancel
              </ActionButton>
              <button
                onClick={confirmDeleteOrder}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-medium shadow-sm"
              >
                Delete Order
              </button>
            </div>
          </div>
        </div>
      )}
      <RetailerPaymentModal
        open={!!paymentTarget}
        target={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onSuccess={reloadOrdersAndProducts}
      />
    </div>
  );
}
