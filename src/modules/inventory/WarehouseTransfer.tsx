import { useState, useRef, useEffect, useMemo } from 'react';
import { ArrowRightLeft, Download, Filter, ChevronDown, Plus, Trash2, FileDown } from 'lucide-react';
import { generateWarehouseTransferPdf } from '../../documents/generators/pdfGenerator';
import { loadWarehousesSafe, resolveWarehouseDetails } from '../../documents/shared/documentHelpers';
import * as XLSX from 'xlsx';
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
import { type Column } from './components/shared';
import {
  warehouseTransferService,
  type WarehouseTransferRecord,
} from "../../services/warehouseTransferService";

// Local rich type for UI — superset of WarehouseTransferRecord
interface WarehouseTransfer {
  id: string;
  transferNo: string;
  date: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseName: string;
  status: string;
  itemsCount: number;
  totalQuantity: number;
  remarks?: string;
  products: TransferLineItem[];
  createdBy?: string;
  createdDate?: string;
  lastUpdatedBy?: string;
  lastUpdatedDate?: string;
}

import { warehouseService, type WarehouseRecord } from "../../services/warehouseService";
import { inventoryService, type InventoryRecord } from "../../services/inventoryService";
import { inwardStockService } from "../../services/inwardStockService";
import { productService, type Product } from "../../services/productService";
import { stockLedgerService } from "../../services/stockLedgerService";
import { batchService, type BatchRecord } from "../../services/batchService";
import { getExpiryStatus } from "../../utils/expiryUtils";

// --- Data Models ---
interface TransferLineItem {
  id: string;
  product: string;
  batchNo: string;
  availableQty: number;
  transferQty: number;
}

const formatDate = (dateString: string | undefined) => {
  if (!dateString) return "-";
  if (dateString.match(/^\d{2}-\d{2}-\d{4}$/)) {
    return dateString;
  }
  if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const [year, month, day] = dateString.split('-');
    return `${day}-${month}-${year}`;
  }
  const date = new Date(dateString);
  if (!isNaN(date.getTime())) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  }
  return dateString;
};

export default function WarehouseTransfer() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  
  const [transferRecords, setTransferRecords] = useState<WarehouseTransfer[]>([]);
  useEffect(() => {
    async function loadTransfers() {
      const records: WarehouseTransferRecord[] = await warehouseTransferService.getAll();
      const whs = await warehouseService.loadWarehouses();
      setTransferRecords(records.map(r => {
        const fromWh = whs.find(w => String(w.id) === String(r.fromWarehouseId));
        const toWh = whs.find(w => String(w.id) === String(r.toWarehouseId));
        return {
          id: r.id || '',
          transferNo: r.transferNo,
          date: r.date,
          fromWarehouseId: String(r.fromWarehouseId),
          toWarehouseId: String(r.toWarehouseId),
          fromWarehouseName: fromWh ? fromWh.name : `Warehouse ${r.fromWarehouseId}`,
          toWarehouseName: toWh ? toWh.name : `Warehouse ${r.toWarehouseId}`,
          status: r.status as WarehouseTransfer['status'] || 'Processing',
          itemsCount: r.itemsCount,
          totalQuantity: r.totalQuantity,
          remarks: r.remarks,
          products: (r.items || []).map((item: any) => ({
            id: String(item.id),
            product: item.product?.code || item.product?.name || String(item.productId),
            batchNo: item.batch?.batchNumber || String(item.batchId),
            availableQty: 0,
            transferQty: item.quantity
          })),
          createdBy: '',
          createdDate: r.date,
          lastUpdatedBy: '',
          lastUpdatedDate: r.date,
        };
      }));
    }
    loadTransfers();
  }, []);

  useEffect(() => {
    batchService.loadBatches();
    inventoryService.loadInventory();
  }, []);

  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<WarehouseTransfer | null>(null);

  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<BatchRecord[]>([]);

  useEffect(() => {
    async function loadBackendData() {
      try {
        await inwardStockService.syncInventory().catch(() => {});
        const [wList, invList, pList, bList] = await Promise.all([
          warehouseService.loadWarehouses(),
          inventoryService.loadInventory(),
          productService.loadProducts(),
          batchService.loadBatches()
        ]);
        setWarehouses(wList);
        setInventory(invList);
        setProducts(pList);
        setBatches(bList);
      } catch (err) {
        console.error("Failed to load backend data in WarehouseTransfer:", err);
      }
    }
    loadBackendData();
  }, []);

  // Initiate Transfer Form State
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    fromWarehouseId: "",
    toWarehouseId: "",
    remarks: "",
    status: "In Transit" as "Draft" | "In Transit" | "Completed" | "Cancelled",
  });

  const [formProducts, setFormProducts] = useState<TransferLineItem[]>([]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredData = transferRecords.filter((item) => {
    const searchLower = search.toLowerCase();
    const matchSearch = 
      item.transferNo.toLowerCase().includes(searchLower) ||
      item.fromWarehouseName.toLowerCase().includes(searchLower) ||
      item.toWarehouseName.toLowerCase().includes(searchLower) ||
      item.products.some((p: TransferLineItem) => p.product.toLowerCase().includes(searchLower) || p.batchNo.toLowerCase().includes(searchLower));
      
    const matchStatus = statusFilter ? item.status === statusFilter : true;
    return matchSearch && matchStatus;
  }).sort((a, b) => new Date(b.createdDate || b.date).getTime() - new Date(a.createdDate || a.date).getTime());

  const columns: Column<WarehouseTransfer>[] = [
    { key: 'transferNo', label: 'Transfer ID', render: (row) => <span className="font-semibold text-violet-700">{row.transferNo}</span> },
    { key: 'date', label: 'Transfer Date', render: (row) => formatDate(row.date) },
    { key: 'fromWarehouseName', label: 'From Location', render: (row) => <span className="font-medium text-slate-800">{row.fromWarehouseName}</span> },
    { key: 'toWarehouseName', label: 'To Location', render: (row) => <span className="font-medium text-slate-800">{row.toWarehouseName}</span> },
    { key: 'itemsCount', label: 'Total Items' },
    { key: 'totalQuantity', label: 'Total Quantity', render: (row) => row.totalQuantity.toLocaleString() },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        let variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info' = 'neutral';
        if (row.status === 'Completed') variant = 'success';
        if (row.status === 'In Transit') variant = 'info';
        if (row.status === 'Cancelled') variant = 'danger';
        if (row.status === 'Draft') variant = 'warning';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
    {
      key: 'id',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-3">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setSelectedRecord(row);
            }}
            className="text-[#163c78] font-medium hover:text-[#0c1f3d]"
          >
            View
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDownloadPdf(row);
            }}
            className="text-slate-500 hover:text-[#163c78] transition-colors"
            title="Download Document (PDF)"
          >
            <FileDown className="w-4 h-4" />
          </button>
        </div>
      )
    }
  ];

  const handleDownloadPdf = async (row: WarehouseTransfer) => {
    const whList = warehouses.length > 0 ? warehouses : await loadWarehousesSafe();
    const fromWh = resolveWarehouseDetails(whList, row.fromWarehouseId || row.fromWarehouseName, '', row.fromWarehouseName);
    const toWh = resolveWarehouseDetails(whList, row.toWarehouseId || row.toWarehouseName, '', row.toWarehouseName);

    const enrichedProducts = (row.products || []).map(prod => ({
      ...prod,
      productName: products.find(p => p.code === prod.product || p.name === prod.product)?.name || prod.product,
    }));

    generateWarehouseTransferPdf({
      ...row,
      fromWarehouseLabel: fromWh.label,
      fromWarehouseAddress: fromWh.address,
      fromWarehouseGst: fromWh.gstNumber,
      fromWarehousePhone: fromWh.phone,
      toWarehouseLabel: toWh.label,
      toWarehouseAddress: toWh.address,
      toWarehouseGst: toWh.gstNumber,
      toWarehousePhone: toWh.phone,
      products: enrichedProducts,
    });
  };

  const handleExportExcel = () => {
    const exportData = filteredData.map(row => ({
      'Transfer ID': row.transferNo,
      'Transfer Date': formatDate(row.date),
      'From Warehouse': row.fromWarehouseName,
      'To Warehouse': row.toWarehouseName,
      'Total Items': row.itemsCount,
      'Total Quantity': row.totalQuantity,
      'Status': row.status,
      'Created By': row.createdBy,
      'Created Date': formatDate(row.createdDate)
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Warehouse Transfer');
    
    const fileName = `warehouse_transfer_${new Date().getTime()}.xlsx`;
    XLSX.writeFile(workbook, fileName);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const headers = ['Transfer ID', 'Transfer Date', 'From Location', 'To Location', 'Total Items', 'Total Quantity', 'Status', 'Created By', 'Created Date'];
    const csvContent = [
      headers.join(','),
      ...filteredData.map(row => 
        [
          row.transferNo, 
          formatDate(row.date), 
          `"${row.fromWarehouseName}"`, 
          `"${row.toWarehouseName}"`, 
          row.itemsCount, 
          row.totalQuantity, 
          row.status,
          `"${row.createdBy}"`,
          formatDate(row.createdDate)
        ].join(',')
      )
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    const fileName = `warehouse_transfer_${new Date().getTime()}.csv`;
    link.setAttribute('download', fileName);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const openCreateModal = async () => {
    try {
      const invList = await inventoryService.loadInventory();
      setInventory(invList);
    } catch (e) {
      console.error(e);
    }
    setFormData({
      date: new Date().toISOString().split("T")[0],
      fromWarehouseId: "",
      toWarehouseId: "",
      remarks: "",
      status: "In Transit",
    });
    setFormProducts([]);
    setShowCreateModal(true);
  };

  const closeCreateModal = () => {
    const isDirty = formProducts.length > 0 || formData.fromWarehouseId !== '' || formData.toWarehouseId !== '' || formData.remarks !== '';
    if (isDirty) {
      if (window.confirm("You have unsaved changes. Are you sure you want to close?")) {
        setShowCreateModal(false);
      }
    } else {
      setShowCreateModal(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showCreateModal) {
        closeCreateModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCreateModal, formProducts, formData]);

  const handleAddProductRow = () => {
    setFormProducts([
      ...formProducts, 
      { id: Date.now().toString(), product: '', batchNo: '', availableQty: 0, transferQty: 0 }
    ]);
  };

  // State-loaded database caches used here: warehouses, inventory, products

  const handleProductChange = (id: string, field: keyof TransferLineItem, value: any) => {
    setFormProducts(prev => prev.map(p => {
      if (p.id !== id) return p;
      const updated = { ...p, [field]: value };
      
      if (field === 'batchNo' && updated.product) {
        const batchInfo = inventory.find(
          (i) =>
            (i.productCode === updated.product || i.productName === updated.product) &&
            i.batchNo === value &&
            String(i.warehouseId) === String(formData.fromWarehouseId)
        );
        updated.availableQty = batchInfo?.availableQty ?? 0;
      }
      
      if (field === 'product') {
        updated.batchNo = '';
        updated.availableQty = 0;
      }

      if (field === 'transferQty') {
        updated.transferQty = Math.floor(Number(value)) || 0;
      }
      
      return updated;
    }));
  };

  const handleRemoveProductRow = (id: string) => {
    setFormProducts(formProducts.filter(p => p.id !== id));
  };

  const autoCalculatedMetrics = useMemo(() => {
    const totalItems = formProducts.length;
    const totalQuantity = formProducts.reduce((acc, curr) => acc + (Number(curr.transferQty) || 0), 0);
    return { totalItems, totalQuantity };
  }, [formProducts]);

  const handleSaveTransfer = async () => {
    if (!formData.fromWarehouseId || !formData.toWarehouseId || !formData.date) {
      alert("Please fill all mandatory fields (Transfer Date, From Location, To Location).");
      return;
    }

    if (formData.fromWarehouseId === formData.toWarehouseId){
      alert("From Location and To Location cannot be the same.");
      return;
    }

    if (formProducts.length === 0) {
      alert("Please add at least one product to transfer.");
      return;
    }

    for (const p of formProducts) {
      if (!p.product || !p.batchNo || !p.transferQty) {
        alert("Please select a Product, Batch No, and enter Transfer Qty for all rows.");
        return;
      }
      if (Number(p.transferQty) <= 0 || !Number.isInteger(Number(p.transferQty))) {
        alert(`Transfer quantity must be a valid integer greater than zero for batch ${p.batchNo}.`);
        return;
      }
      if (Number(p.transferQty) > p.availableQty) {
        alert(`Transfer quantity cannot exceed Available Qty (${p.availableQty}) for batch ${p.batchNo}.`);
        return;
      }
      
      const batchInfo = batchService.getAll().find(b => b.productCode === p.product && b.batchNo === p.batchNo);
      if (batchInfo) {
        if (batchInfo.status !== "Active") {
          alert(`Batch ${p.batchNo} is not active and cannot be transferred.`);
          return;
        }
        if (getExpiryStatus(batchInfo.expDate) === "Expired") {
          alert(`Batch ${p.batchNo} is expired and cannot be transferred.`);
          return;
        }
      }
      
      const productInfo = products.find(prod => prod.code === p.product);
      if (productInfo && productInfo.reorderLevel) {
        if (p.availableQty < Number(productInfo.reorderLevel)) {
          if (!window.confirm(`Warning: The selected batch ${p.batchNo} for ${productInfo.name} is currently below the configured Reorder Level (${productInfo.reorderLevel}). Do you want to continue with the transfer?`)) {
            return;
          }
        }
      }
    }

    const trimmedRemarks = formData.remarks.trim();
    if (trimmedRemarks.length > 250) {
      alert("Remarks cannot exceed 250 characters.");
      return;
    }

    const newTransferNo = `TRF-${new Date().getFullYear()}-${String(transferRecords.length + 1).padStart(3, '0')}`;
    
    const newRecord: any = {
      transferNo: newTransferNo,
      date: new Date(formData.date).toISOString(),
      fromWarehouseId: Number(formData.fromWarehouseId),
      toWarehouseId: Number(formData.toWarehouseId),
      remarks: trimmedRemarks,
      itemsCount: autoCalculatedMetrics.totalItems,
      totalQuantity: autoCalculatedMetrics.totalQuantity,
      status: formData.status,
      items: formProducts.map(p => {
        const prod = products.find(prod => prod.code === p.product || prod.name === p.product);
        const productId = prod?.id || 0;
        const matchedBatch = batchService.getAll().find(b => b.batchNo === p.batchNo && (b.productCode === p.product || b.productId === String(productId)));
        const matchedInv = inventory.find(i => i.batchNo === p.batchNo && (i.productCode === p.product || i.productName === p.product) && String(i.warehouseId) === String(formData.fromWarehouseId));
        const batchId = matchedBatch?.id || (matchedInv as any)?.batchId || 0;
        return {
          productId: Number(productId),
          batchId: Number(batchId),
          quantity: Number(p.transferQty)
        };
      })
    };

    const invalidItems = newRecord.items.filter((item: any) => !item.productId || !item.batchId);
    if (invalidItems.length > 0) {
      alert("Failed to find valid Product ID or Batch ID in database. Please ensure product and batch exist.");
      return;
    }

    const success = await warehouseTransferService.add(newRecord);
    if (success) {
      const records = await warehouseTransferService.getAll();
      const whs = await warehouseService.loadWarehouses();
      setTransferRecords(records.map(r => {
        const fromWh = whs.find(w => String(w.id) === String(r.fromWarehouseId));
        const toWh = whs.find(w => String(w.id) === String(r.toWarehouseId));
        return {
          id: r.id || '',
          transferNo: r.transferNo,
          date: r.date,
          fromWarehouseId: String(r.fromWarehouseId),
          toWarehouseId: String(r.toWarehouseId),
          fromWarehouseName: fromWh ? fromWh.name : `Warehouse ${r.fromWarehouseId}`,
          toWarehouseName: toWh ? toWh.name : `Warehouse ${r.toWarehouseId}`,
          status: r.status,
          itemsCount: r.itemsCount,
          totalQuantity: r.totalQuantity,
          remarks: r.remarks,
          products: [],
        };
      }));

      if (formData.status === "In Transit" || formData.status === "Completed") {
        for (const item of formProducts) {
          const source = inventoryService.getAll().find(
            r => r.productCode === item.product && r.batchNo === item.batchNo && r.warehouseId === formData.fromWarehouseId
          );

          await stockLedgerService.addRecord({
            id: Date.now().toString() + Math.random().toString(),
            transactionNo: newTransferNo,
            transactionDate: new Date().toISOString(),
            productCode: item.product,
            productName: products.find(p => p.code === item.product)?.name ?? "",
            batchNo: item.batchNo,
            warehouseId: formData.fromWarehouseId,
            transactionType: "TRANSFER_OUT",
            inQty: 0,
            outQty: Number(item.transferQty),
            balanceQty: source?.availableQty ?? 0,
            remarks: trimmedRemarks || "Warehouse Transfer",
          });

          if (formData.status === "Completed") {
            const destination = inventoryService.getAll().find(
              (r) => r.productCode === item.product && r.batchNo === item.batchNo && r.warehouseId === formData.toWarehouseId
            );
              
            await stockLedgerService.addRecord({
              id: Date.now().toString() + Math.random().toString(),
              transactionNo: newTransferNo,
              transactionDate: new Date().toISOString(),
              productCode: item.product,
              productName: products.find(p => p.code === item.product)?.name ?? "",
              batchNo: item.batchNo,
              warehouseId: formData.toWarehouseId,
              transactionType: "TRANSFER_IN",
              inQty: Number(item.transferQty),
              outQty: 0,
              balanceQty: destination?.availableQty ?? Number(item.transferQty),
              remarks: trimmedRemarks || "Warehouse Transfer",
            });
          }
        }
      }

      setShowCreateModal(false);
      alert("Warehouse transfer initiated successfully!");
    } else {
      alert("Failed to initiate warehouse transfer in backend");
    }
  };

  const handleCompleteTransfer = async (transfer: WarehouseTransfer) => {
    const success = await warehouseTransferService.updateStatus(transfer.id, "Completed");
    if (!success) {
      alert("Failed to update transfer status in the database.");
      return;
    }

    const updatedTransfers: WarehouseTransfer[] = transferRecords.map((t) =>
      t.id === transfer.id
        ? {
            ...t,
            status: "Completed" as const,
            lastUpdatedBy: "System Admin",
            lastUpdatedDate: new Date().toISOString(),
          }
        : t
    );

    for (const item of transfer.products) {
      const destination = inventory.find(
        (r) => r.productCode === item.product && r.batchNo === item.batchNo && r.warehouseId === transfer.toWarehouseId
      );
      
      const source = inventory.find(
        r => r.productCode === item.product && r.batchNo === item.batchNo && r.warehouseId === transfer.fromWarehouseId
      );

      if (destination) {
        destination.availableQty += Number(item.transferQty);
        destination.lastUpdated = new Date().toISOString();
        
        await stockLedgerService.addRecord({
          id: Date.now().toString() + Math.random().toString(),
          transactionNo: transfer.transferNo,
          transactionDate: new Date().toISOString(),
          productCode: item.product,
          productName: products.find(p => p.code === item.product)?.name ?? "",
          batchNo: item.batchNo,
          warehouseId: transfer.toWarehouseId,
          transactionType: "TRANSFER_IN",
          inQty: Number(item.transferQty),
          outQty: 0,
          balanceQty: destination.availableQty,
          remarks: transfer.remarks || "Warehouse Transfer",
        });
      } else if (source) {
        inventory.push({
          ...source,
          id: Date.now().toString() + Math.random().toString(),
          warehouseId: transfer.toWarehouseId,
          warehouseCode: warehouses.find(w => w.id === transfer.toWarehouseId)?.code ?? "",
          warehouseName: warehouses.find(w => w.id === transfer.toWarehouseId)?.name ?? "",
          availableQty: Number(item.transferQty),
          lastUpdated: new Date().toISOString(),
        });
        
        await stockLedgerService.addRecord({
          id: Date.now().toString() + Math.random().toString(),
          transactionNo: transfer.transferNo,
          transactionDate: new Date().toISOString(),
          productCode: item.product,
          productName: products.find(p => p.code === item.product)?.name ?? "",
          batchNo: item.batchNo,
          warehouseId: transfer.toWarehouseId,
          transactionType: "TRANSFER_IN",
          inQty: Number(item.transferQty),
          outQty: 0,
          balanceQty: Number(item.transferQty),
          remarks: transfer.remarks || "Warehouse Transfer",
        });
      }
    }

    // Update local state — saveAll not available on service, persist via add for new records
    setTransferRecords(updatedTransfers);

    setSelectedRecord({
      ...transfer,
      status: "Completed",
      lastUpdatedBy: "System Admin",
      lastUpdatedDate: new Date().toISOString(),
    });

    alert("Transfer completed successfully.");
  };

  // State-loaded database cache used here: batches
  
  const eligibleInventory = inventory.filter((stock) => {
    if (String(stock.warehouseId) !== String(formData.fromWarehouseId)) return false;
    if ((Number(stock.availableQty) || 0) <= 0) return false;
    const batchInfo = batches.find(b => 
      b.batchNo === stock.batchNo && (
        !b.productCode || !stock.productCode || b.productCode === stock.productCode
      )
    );
    if (batchInfo) {
      if (batchInfo.status === "Inactive" || batchInfo.status === "Expired") return false;
      if (batchInfo.expDate && getExpiryStatus(batchInfo.expDate) === "Expired") return false;
    }
    return true;
  });

  const availableProducts = eligibleInventory
    .filter(
      (item, index, arr) =>
        arr.findIndex((x) => (x.productCode || x.productName) === (item.productCode || item.productName)) === index,
    );



  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Warehouse Transfer Management"
        subtitle="Manage stock transfers between internal warehouses."
        actions={
          <>
            <div className="relative inline-block text-left" ref={exportMenuRef}>
              <ActionButton 
                variant="secondary" 
                icon={<Download className="w-4 h-4" />}
                onClick={() => setShowExportMenu(!showExportMenu)}
              >
                Export
                <ChevronDown className="w-3 h-3 ml-1" />
              </ActionButton>
              
              {showExportMenu && (
                <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                  <div className="py-1" role="menu" aria-orientation="vertical">
                    <button
                      onClick={handleExportExcel}
                      className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                      role="menuitem"
                    >
                      Export as Excel (.xlsx)
                    </button>
                    <button
                      onClick={handleExportCSV}
                      className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                      role="menuitem"
                    >
                      Export as CSV (.csv)
                    </button>
                  </div>
                </div>
              )}
            </div>
            <ActionButton icon={<ArrowRightLeft className="w-4 h-4" />} onClick={openCreateModal}>
              Initiate Transfer
            </ActionButton>
          </>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search transfer ID, location, product or batch..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'In Transit', value: 'In Transit' },
            { label: 'Completed', value: 'Completed' },
            { label: 'Draft', value: 'Draft' },
            { label: 'Cancelled', value: 'Cancelled' },
          ]}
          placeholder="All Status"
        />
      </FilterBar>

      <TableCard>
        <div className="overflow-x-auto">
          <DataTable
            columns={columns}
            data={filteredData}
            emptyMessage="No transfer records found."
          />
        </div>
      </TableCard>

      {/* Initiate Transfer Modal */}
      {showCreateModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeCreateModal();
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-slate-900">Initiate Warehouse Transfer</h2>
              <button onClick={closeCreateModal} className="text-slate-500 hover:text-slate-800">✕</button>
            </div>

            <div className="space-y-8">
              
              {/* Transfer Information */}
              <section>
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Transfer Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Transfer Number</label>
                    <input type="text" readOnly value="Auto Generated" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-500 cursor-not-allowed" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Transfer Date *</label>
                    <input type="date" value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} className="w-full border border-slate-200 rounded-lg px-3 py-2" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">From Location *</label>
                    <select  value={formData.fromWarehouseId} onChange={(e) => {
                      setFormData({...formData,fromWarehouseId: e.target.value});
                      setFormProducts([]);
                    }}>
                      <option value="">Select Warehouse</option>  
                      {warehouses.filter(w => w.status === "Active").map(w => (
                        <option key={w.id} value={w.id}>
                          {w.code} - {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">To Location *</label>
                    <select value={formData.toWarehouseId} onChange={e => setFormData({...formData, toWarehouseId: e.target.value})} className={`w-full border border-slate-200 rounded-lg px-3 py-2 ${formData.fromWarehouseId && formData.toWarehouseId === formData.fromWarehouseId ? 'border-rose-400 bg-rose-50' : ''}`}>
                      <option value="">Select Location</option>
                      {warehouses.filter(w => w.status === "Active").map(w => (
                        <option key={w.id} value={w.id}>
                          {w.code} - {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Remarks (Optional)</label>
                    <input type="text" maxLength={250} value={formData.remarks} onChange={e => setFormData({...formData, remarks: e.target.value})} className="w-full border border-slate-200 rounded-lg px-3 py-2" placeholder="e.g. Emergency Stock Replenishment" />
                  </div>
                </div>
              </section>

              {/* Product Details Grid */}
              <section>
                <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
                  <h3 className="text-sm font-semibold text-slate-700">Product Details</h3>
                  <button 
                    onClick={handleAddProductRow} 
                    disabled={!formData.fromWarehouseId}
                    className={`text-sm font-medium flex items-center ${!formData.fromWarehouseId ? 'text-slate-400 cursor-not-allowed' : 'text-[#163c78] hover:text-[#0c1f3d]'}`}
                    title={!formData.fromWarehouseId ? "Select 'From Location' first" : ""}
                  >
                    <Plus className="w-4 h-4 mr-1" /> Add Row
                  </button>
                </div>
                
                <div className="overflow-x-auto pb-4">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 uppercase bg-slate-50">
                      <tr>
                        <th className="px-3 py-2 whitespace-nowrap">Product</th>
                        <th className="px-3 py-2 whitespace-nowrap">Batch No</th>
                        <th className="px-3 py-2 whitespace-nowrap w-32">Available Qty</th>
                        <th className="px-3 py-2 whitespace-nowrap w-32">Transfer Qty</th>
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {formProducts.map((prod) => (
                        <tr key={prod.id} className="border-b border-slate-100">
                          <td className="px-2 py-2 min-w-[200px]">
                            <select value={prod.product} onChange={e => handleProductChange(prod.id, 'product', e.target.value)} className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm">
                              <option value="">Select Product</option>
                              {availableProducts.map(p => {
                                const prodDetails = products.find(x => x.code === p.productCode || x.name === p.productName);
                                const displayName = prodDetails?.name || p.productName || p.productCode;
                                const val = p.productCode || prodDetails?.code || p.productName;
                                return <option key={val} value={val}>{displayName}</option>;
                              })}
                            </select>
                          </td>
                          <td className="px-2 py-2 min-w-[150px]">
                            <select value={prod.batchNo} onChange={e => handleProductChange(prod.id, 'batchNo', e.target.value)} className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm" disabled={!prod.product}>
                              <option value="">Select Batch</option>
                              {prod.product && eligibleInventory.filter(i => (i.productCode === prod.product || i.productName === prod.product)).map(b => (
                                <option key={b.batchNo} value={b.batchNo}>{b.batchNo} ({b.availableQty} available)</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <input type="number" readOnly value={prod.availableQty || ''} className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1.5 text-sm text-slate-500 cursor-not-allowed" placeholder="0" />
                          </td>
                          <td className="px-2 py-2">
                            <input type="number" value={prod.transferQty || ''} onChange={e => handleProductChange(prod.id, 'transferQty', e.target.value)} className={`w-full border rounded px-2 py-1.5 text-sm ${prod.transferQty > prod.availableQty ? 'border-rose-300 bg-rose-50' : 'border-slate-200'}`} min="1" max={prod.availableQty} placeholder="0" />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button onClick={() => handleRemoveProductRow(prod.id)} className="text-slate-400 hover:text-rose-600 transition-colors">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {formProducts.length === 0 && (
                        <tr>
                          <td colSpan={5} className="text-center py-6 text-sm text-slate-500">
                            No products added yet. Click "Add Row" to begin.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Summary Section */}
              <section className="bg-slate-50 p-4 rounded-xl border border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">Total Items</span>
                  <span className="text-lg font-bold text-slate-900">{autoCalculatedMetrics.totalItems}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">Total Quantity</span>
                  <span className="text-lg font-bold text-slate-900">{autoCalculatedMetrics.totalQuantity.toLocaleString()}</span>
                </div>
              </section>

              {/* Status Section */}
              <section>
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Transfer Status</h3>
                <div className="w-full md:w-1/2">
                  <select value={formData.status} onChange={e => setFormData({...formData, status: e.target.value as any})} className="w-full border border-slate-200 rounded-lg px-3 py-2">
                    <option value="Draft">Draft</option>
                    <option value="In Transit">In Transit</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </section>

            </div>

            {/* Modal Footer */}
            <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-slate-200">
              <ActionButton variant="secondary" onClick={closeCreateModal}>Cancel</ActionButton>
              <ActionButton onClick={handleSaveTransfer}>Initiate Transfer</ActionButton>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Details Drawer */}
      <Drawer
        open={!!selectedRecord}
        onClose={() => setSelectedRecord(null)}
        title="Warehouse Transfer Details"
      >
        {selectedRecord && (
          <div className="space-y-6">
            
            {/* Transfer Information */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Transfer Information</h3>
              <div className="space-y-2">
                <DrawerField label="Transfer Number" value={<span className="font-mono text-violet-700 bg-[#163c78]/10 px-2 py-1 rounded">{selectedRecord.transferNo}</span>} />
                <DrawerField label="Transfer Date" value={formatDate(selectedRecord.date)} />
                <DrawerField label="From Location" value={selectedRecord.fromWarehouseName} />
                <DrawerField label="To Location" value={selectedRecord.toWarehouseName} />
                <DrawerField label="Status" value={<Badge variant={selectedRecord.status === 'Completed' ? 'success' : selectedRecord.status === 'In Transit' ? 'info' : selectedRecord.status === 'Cancelled' ? 'danger' : 'warning'}>{selectedRecord.status}</Badge>} />
                <DrawerField label="Remarks" value={selectedRecord.remarks || 'N/A'} />
              </div>
            </div>

            {/* Product Details Table */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Product Details</h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2">Batch No</th>
                      <th className="px-3 py-2 text-right">Transfer Quantity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedRecord.products.map(prod => (
                      <tr key={prod.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{products.find(p => p.code === prod.product)?.name || prod.product}</td>
                        <td className="px-3 py-2 text-slate-600">{prod.batchNo}</td>
                        <td className="px-3 py-2 text-right font-medium">{prod.transferQty.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Summary Information */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Summary</h3>
              <div className="space-y-2 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-slate-500">Total Items</span>
                  <span className="font-semibold text-slate-900">{selectedRecord.itemsCount}</span>
                </div>
                <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-200">
                  <span className="font-medium text-slate-700">Total Quantity</span>
                  <span className="text-lg font-bold text-violet-700">{selectedRecord.totalQuantity.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* Audit Information */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Audit Information</h3>
              <div className="space-y-2">
                <DrawerField label="Created By" value={selectedRecord.createdBy} />
                <DrawerField label="Created On" value={formatDate(selectedRecord.createdDate)} />
                <DrawerField label="Updated By" value={selectedRecord.lastUpdatedBy} />
                <DrawerField label="Updated On" value={formatDate(selectedRecord.lastUpdatedDate)} />
              </div>
            </div>

            <div className="pt-6 border-t border-slate-100 flex justify-end gap-3">
              <ActionButton
                variant="secondary"
                icon={<FileDown className="w-4 h-4" />}
                onClick={() => handleDownloadPdf(selectedRecord)}
              >
                Download PDF
              </ActionButton>
              {selectedRecord.status === "In Transit" && (
                <ActionButton onClick={() => handleCompleteTransfer(selectedRecord)}>
                  Complete Transfer
                </ActionButton>
              )}
              <ActionButton variant="secondary" onClick={() => setSelectedRecord(null)}>
                Close
              </ActionButton>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}