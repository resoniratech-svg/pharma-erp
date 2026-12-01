// TransportChallanManagement.tsx
import { useState, useMemo, useEffect, useRef } from 'react';
import { Plus, Download, Filter, ChevronDown, Eye, FileDown, Printer } from 'lucide-react';
import { generatePdf } from '../../documents/generators/pdfGenerator';

import jsPDF from 'jspdf';
import { applyTransportChallanTemplate } from '../../documents/templates/TransportChallanTemplate';
import logoPng from '../../assets/logo/mj-healthcare-logo1.svg';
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
import { type Column, type BadgeVariant } from './components/shared';
import { transportChallanService, type Challan } from '../../services/transportChallanService';
import { warehouseService } from '../../services/warehouseService';
import { apiRequest } from '../../services/apiClient';
import { orderService } from '../../services/orderService';
import { billingService } from '../../services/billingService';

const formatDate = (dateString: string) => {
  if (!dateString) return "N/A";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
};

let cachedLogoBase64: string | null = null;

const getLogoBase64 = async (): Promise<string> => {
  if (cachedLogoBase64) return cachedLogoBase64;
  try {
    const res = await fetch(logoPng);
    const blob = await res.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        cachedLogoBase64 = reader.result as string;
        resolve(cachedLogoBase64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (error) {
    console.error('Failed to load logo base64:', error);
    return '';
  }
};

export default function TransportChallans() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [challans, setChallans] = useState<Challan[]>([]);
  const [dispatches, setDispatches] = useState<any[]>([]);
  
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [selectedChallan, setSelectedChallan] = useState<Challan | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedDispatchNo, setSelectedDispatchNo] = useState('');
  const [dispatchSearch, setDispatchSearch] = useState('');
  const [showDispatchDropdown, setShowDispatchDropdown] = useState(false);
  
  const [activeDispatch, setActiveDispatch] = useState<any | null>(null);
  const [newTransporter, setNewTransporter] = useState('');
  const [newVehicle, setNewVehicle] = useState('');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverMobile, setNewDriverMobile] = useState('');
  const [newRemarks, setNewRemarks] = useState('');
  const [nextChallanNo, setNextChallanNo] = useState('');

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreateModal(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  useEffect(() => {
    Promise.all([
      transportChallanService.loadChallans(),
      transportChallanService.loadDispatches()
    ]).then(([challansData, dispatchesData]) => {
      setChallans(challansData);
      setDispatches(dispatchesData);
    });

    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (showCreateModal) {
      setNextChallanNo(transportChallanService.generateNextChallanNumber());
    }
  }, [showCreateModal, challans]);

  useEffect(() => {
    if (selectedDispatchNo) {
      const disp = dispatches.find(d => d.dispatchId === selectedDispatchNo);
      if (disp) {
        setActiveDispatch(disp);
        setNewTransporter(disp.transporter || '');
        setNewVehicle(disp.vehicleNumber || '');
        setNewDriverName(disp.driverName || '');
        setNewDriverMobile(disp.driverMobile || '');
      }
    } else {
      setActiveDispatch(null);
      setNewTransporter('');
      setNewVehicle('');
      setNewDriverName('');
      setNewDriverMobile('');
    }
  }, [selectedDispatchNo, dispatches]);

  const filteredData = useMemo(() => {
    const sortedChallans = challans.slice().sort((a, b) => {
      const numA = Number(String(a.id).replace(/\D/g, '')) || 0;
      const numB = Number(String(b.id).replace(/\D/g, '')) || 0;
      return numB - numA;
    });
    return sortedChallans.filter((item) => {
      const searchStr = search.toLowerCase();
      const matchSearch = item.challanNo.toLowerCase().includes(searchStr) || 
                          item.dispatchNo.toLowerCase().includes(searchStr) || 
                          item.customer.toLowerCase().includes(searchStr) ||
                          item.transporter.toLowerCase().includes(searchStr) ||
                          item.vehicleNo.toLowerCase().includes(searchStr);
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      return matchSearch && matchStatus;
    });
  }, [challans, search, statusFilter]);

  const columns: Column<Challan>[] = [
    { key: 'challanNo', label: 'Challan No', render: (row) => <span className="font-semibold text-slate-900">{row.challanNo}</span> },
    { key: 'challanDate', label: 'Challan Date', render: (row) => <span className="text-slate-600">{formatDate(row.challanDate)}</span> },
    { key: 'dispatchNo', label: 'Dispatch No', render: (row) => <span className="text-slate-700">{row.dispatchNo}</span> },
    { key: 'customer', label: 'Customer', render: (row) => <span className="font-medium text-slate-800">{row.customer}</span> },
    { key: 'transporter', label: 'Transporter' },
    { key: 'vehicleNo', label: 'Vehicle No', render: (row) => <span className="font-mono text-slate-600">{row.vehicleNo}</span> },
    { key: 'totalQty', label: 'Total Qty', render: (row) => <span className="font-medium text-slate-900">{row.totalQty}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        let variant: BadgeVariant = 'neutral';
        if (row.status === 'Generated') variant = 'info';
        if (row.status === 'In Transit') variant = 'warning';
        if (row.status === 'Delivered') variant = 'success';
        if (row.status === 'Cancelled') variant = 'danger';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-3">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setSelectedChallan(row);
            }}
            className="text-slate-400 hover:text-[#163c78] transition-colors"
            title="View Challan"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDownloadPDF(row);
            }}
            className="text-slate-400 hover:text-[#163c78] transition-colors"
            title="Download PDF"
          >
            <FileDown className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handlePrint(row);
            }}
            className="text-slate-400 hover:text-[#163c78] transition-colors"
            title="Print Challan"
          >
            <Printer className="w-4 h-4" />
          </button>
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
      'Challan No': row.challanNo,
      'Challan Date': formatDate(row.challanDate),
      'Dispatch No': row.dispatchNo,
      'Customer': row.customer,
      'Transporter': row.transporter,
      'Vehicle No': row.vehicleNo,
      'Total Qty': row.totalQty,
      'Status': row.status
    }));
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Challans');
    XLSX.writeFile(workbook, `transport_challans_${getFormattedDate()}.xlsx`);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const headers = ['Challan No', 'Challan Date', 'Dispatch No', 'Customer', 'Transporter', 'Vehicle No', 'Total Qty', 'Status'];
    const csvContent = [
      headers.join(','),
      ...filteredData.map(row => 
        [
          `"${row.challanNo}"`, `"${formatDate(row.challanDate)}"`, `"${row.dispatchNo}"`, `"${row.customer}"`,
          `"${row.transporter}"`, `"${row.vehicleNo}"`, row.totalQty, `"${row.status}"`
        ].join(',')
      )
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `transport_challans_${getFormattedDate()}.csv`;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const enrichChallanForPdf = async (challan: Challan) => {
    const linkedDispatch = dispatches.find(
      d => d.dispatchId === challan.dispatchNo || d.dispatchNo === challan.dispatchNo
    );

    const whList =
      warehouseService.getAll().length > 0
        ? warehouseService.getAll()
        : await warehouseService.loadWarehouses().catch(() => []);

    const sourceWh = whList.find(
      w => (w.name || '').trim().toLowerCase() === (challan.sourceWarehouse || '').trim().toLowerCase()
    );
    const sourceWarehouseAddress = sourceWh
      ? [sourceWh.address, sourceWh.city, sourceWh.state, sourceWh.pinCode].filter(Boolean).join(', ')
      : '';
    const sourceWarehouseGst = sourceWh?.gstNumber || '';
    const sourceWarehousePhone = sourceWh?.phone && sourceWh.phone !== 'N/A' ? sourceWh.phone : '';

    let deliveryAddress = (challan as any).deliveryAddress || linkedDispatch?.deliveryAddress || '';
    let gstNumber = (challan as any).gstNumber || '';
    let customerMobile = (challan as any).customerMobile || '';

    const customerKey = (challan.customer || '').trim().toLowerCase();

    // 1. Check destination warehouse (for Warehouse Transfers)
    if (customerKey) {
      const destWh = whList.find(w => (w.name || '').trim().toLowerCase() === customerKey);
      if (destWh) {
        if (!deliveryAddress) {
          deliveryAddress = [destWh.address, destWh.city, destWh.state, destWh.pinCode].filter(Boolean).join(', ');
        }
        if (!gstNumber && destWh.gstNumber) gstNumber = destWh.gstNumber;
        if (!customerMobile && destWh.phone && destWh.phone !== 'N/A') customerMobile = destWh.phone;
      }
    }

    // 2. Check linked order & local billing / customer caches
    if ((!deliveryAddress || !gstNumber || !customerMobile) && customerKey) {
      try {
        const orderId = challan.orderNo || linkedDispatch?.orderId;
        if (orderId) {
          const matchedOrder = orderService.getAll().find((o: any) => o.orderNo === orderId || o.id === orderId);
          if (matchedOrder && !deliveryAddress && matchedOrder.deliveryLocation) {
            deliveryAddress = matchedOrder.deliveryLocation;
          }
        }
      } catch (_) {}

      try {
        const inv = billingService
          .getInvoices()
          .find(i => (i.customerName || '').trim().toLowerCase() === customerKey);
        if (inv) {
          if (!deliveryAddress && inv.customerAddress) deliveryAddress = inv.customerAddress;
          if (!gstNumber && inv.gstin) gstNumber = inv.gstin;
          if (!customerMobile && inv.mobileNumber) customerMobile = inv.mobileNumber;
        }
      } catch (_) {}

      try {
        const customCusts = JSON.parse(localStorage.getItem('pharma_custom_customers') || '[]');
        const matchedCustom = customCusts.find((c: any) => (c.name || '').trim().toLowerCase() === customerKey);
        if (matchedCustom) {
          if (!deliveryAddress && matchedCustom.address) deliveryAddress = matchedCustom.address;
          if (!gstNumber && (matchedCustom.gstin || matchedCustom.gstNumber)) gstNumber = matchedCustom.gstin || matchedCustom.gstNumber;
          if (!customerMobile && (matchedCustom.mobile || matchedCustom.mobileNumber)) customerMobile = matchedCustom.mobile || matchedCustom.mobileNumber;
        }
      } catch (_) {}
    }

    // 3. Query backend party records (distributors, retailers, chemists, hospitals, users) if still missing
    if ((!deliveryAddress || !gstNumber || !customerMobile) && customerKey) {
      const results = await Promise.allSettled([
        apiRequest<{ success: boolean; data: any[] }>('/distributors'),
        apiRequest<{ success: boolean; data: any[] }>('/retailers'),
        apiRequest<{ success: boolean; data: any[] }>('/chemists'),
        apiRequest<{ success: boolean; data: any[] }>('/hospitals'),
        apiRequest<{ success: boolean; data: any[] }>('/users'),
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
        const match = rows.find((p: any) => (p.name || p.fullName || '').trim().toLowerCase() === customerKey);
        if (!match) continue;

        const meta =
          (match.email && userMetaMap[match.email.toLowerCase()]) ||
          userMetaMap[String(match.id)] ||
          {};

        if (!deliveryAddress) {
          deliveryAddress =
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
        if (!customerMobile) {
          customerMobile = match.mobile || match.mobileNumber || match.phone || meta.mobile || '';
        }
      }
    }

    return {
      ...challan,
      challanDate: formatDate(challan.challanDate),
      dispatchDate: formatDate(challan.dispatchDate),
      createdDate: formatDate(challan.createdDate),
      sourceWarehouseAddress,
      sourceWarehouseGst,
      sourceWarehousePhone,
      deliveryAddress,
      gstNumber,
      customerMobile,
    };
  };

  const handleDownloadPDF = async (challan: Challan) => {
    const base64 = await getLogoBase64();
    const originalAddImage = (jsPDF.prototype as any).addImage;
    
    if (base64) {
      (jsPDF.prototype as any).addImage = function(imageData: any, format: any, ...args: any[]) {
        if (imageData === logoPng) {
          return originalAddImage.apply(this, [base64, format, ...args]);
        }
        return originalAddImage.apply(this, [imageData, format, ...args]);
      };
    }
    
    try {
      const formattedChallan = await enrichChallanForPdf(challan);
      generatePdf(formattedChallan as any);
    } finally {
      if (base64) {
        (jsPDF.prototype as any).addImage = originalAddImage;
      }
    }
  };

  const handlePrint = async (challan: Challan) => {
    const base64 = await getLogoBase64();
    const originalAddImage = (jsPDF.prototype as any).addImage;
    
    if (base64) {
      (jsPDF.prototype as any).addImage = function(imageData: any, format: any, ...args: any[]) {
        if (imageData === logoPng) {
          return originalAddImage.apply(this, [base64, format, ...args]);
        }
        return originalAddImage.apply(this, [imageData, format, ...args]);
      };
    }

    try {
      const doc = new jsPDF();
      const formattedChallan = await enrichChallanForPdf(challan);
      applyTransportChallanTemplate(doc, formattedChallan as any);
      
      const pdfUrl = doc.output('bloburl');
      const iframe = document.createElement('iframe');
      
      // Use fixed positioning off-screen to avoid display:none print blocking in some browsers
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = 'none';
      iframe.src = pdfUrl.toString();
      
      iframe.onload = () => {
        setTimeout(() => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        }, 500);
      };
      
      document.body.appendChild(iframe);
      
      // Cleanup the iframe after printing dialog appears
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 15000);
    } catch (err) {
      console.error('Print failed:', err);
    } finally {
      if (base64) {
        (jsPDF.prototype as any).addImage = originalAddImage;
      }
    }
  };

  const handleGenerateChallan = () => {
    if (!activeDispatch) return alert("Dispatch Number is required.");
    
    if (challans.some(c => c.dispatchNo === activeDispatch.dispatchId && c.status !== 'Cancelled')) {
      return alert("A Transport Challan already exists for this Dispatch Number.");
    }
    
    const today = new Date();
    today.setHours(0,0,0,0);
    const selDate = new Date(newDate);
    selDate.setHours(0,0,0,0);
    if (selDate > today) return alert("Challan Date cannot be a future date.");

    const tTransporter = newTransporter.trim();
    if (!tTransporter) return alert("Transporter is required.");
    if (tTransporter.length > 100) return alert("Transporter cannot exceed 100 characters.");

    const tVehicle = newVehicle.trim();
    if (!tVehicle) return alert("Vehicle Number is required.");
    if (tVehicle.length > 20) return alert("Vehicle Number cannot exceed 20 characters.");
    if (!/^[A-Za-z0-9 -]+$/.test(tVehicle)) return alert("Vehicle Number allows only letters, numbers, spaces, and hyphens.");

    const tDriver = newDriverName.trim();
    if (!tDriver) return alert("Driver Name is required.");
    if (tDriver.length > 100) return alert("Driver Name cannot exceed 100 characters.");
    if (!/^[A-Za-z\s]+$/.test(tDriver)) return alert("Driver Name can only contain alphabets and spaces.");

    const tMobile = newDriverMobile.trim();
    if (!tMobile) return alert("Driver Mobile is required.");
    if (!/^\d{10}$/.test(tMobile)) return alert("Driver Mobile must be exactly 10 digits (no alphabets or special characters).");

    const tRemarks = newRemarks.trim().substring(0, 250);

    const challanNo = transportChallanService.generateNextChallanNumber();
    const currentUser = transportChallanService.getCurrentUser();
    
    const newChallanObj: Challan = {
      id: Date.now().toString(),
      challanNo,
      challanDate: newDate,
      dispatchNo: activeDispatch.dispatchId,
      dispatchDate: activeDispatch.date,
      dispatchType: activeDispatch.dispatchType || 'Outward Stock',
      orderNo: activeDispatch.orderId || '',
      customer: activeDispatch.client,
      sourceWarehouse: activeDispatch.sourceWarehouse,
      transporter: newTransporter,
      vehicleNo: newVehicle,
      driverName: newDriverName,
      driverMobile: newDriverMobile,
      totalItems: activeDispatch.totalItems,
      totalQty: activeDispatch.totalQuantity,
      status: 'Generated',
      products: activeDispatch.products.map((p: any) => ({ ...p })),
      remarks: tRemarks,
      createdBy: currentUser?.fullName || 'System User',
      createdDate: new Date().toISOString().split('T')[0]
    } as Challan;

    transportChallanService.createChallan(newChallanObj)
      .then(() => {
        transportChallanService.loadChallans().then((data) => {
          setChallans(data);
        });
      })
      .catch((err: any) => {
        alert(err.message || "Failed to create transport challan");
      });
    
    setShowCreateModal(false);
    
    setNewDate(new Date().toISOString().split('T')[0]);
    setSelectedDispatchNo('');
    setDispatchSearch('');
    setShowDispatchDropdown(false);
    setActiveDispatch(null);
    setNewTransporter('');
    setNewVehicle('');
    setNewDriverName('');
    setNewDriverMobile('');
    setNewRemarks('');

    alert('Transport Challan generated successfully!');
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      setShowCreateModal(false);
    }
  };

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Transport Challan Management"
        subtitle="Generate and manage transport challans for dispatched orders."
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
                    <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export Excel (.xlsx)</button>
                    <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export CSV (.csv)</button>
                  </div>
                </div>
              )}
            </div>
            <ActionButton icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreateModal(true)}>
              Generate Challan
            </ActionButton>
          </>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search challan, dispatch, customer or vehicle..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Status:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Generated', value: 'Generated' },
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
          emptyMessage="No transport challans found."
        />
      </TableCard>

      <Drawer open={!!selectedChallan} onClose={() => setSelectedChallan(null)} title="Transport Challan Details">
        {selectedChallan && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Challan Information</h3>
              <div className="space-y-2">
                <DrawerField label="Challan Number" value={<span className="font-semibold text-slate-900">{selectedChallan.challanNo}</span>} />
                <DrawerField label="Challan Date" value={formatDate(selectedChallan.challanDate)} />
                <DrawerField label="Dispatch Number" value={selectedChallan.dispatchNo} />
                <DrawerField label="Status" value={
                  <Badge variant={
                    selectedChallan.status === 'Generated' ? 'info' : 
                    selectedChallan.status === 'In Transit' ? 'warning' : 
                    selectedChallan.status === 'Delivered' ? 'success' : 'danger'
                  }>
                    {selectedChallan.status}
                  </Badge>
                } />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Customer & Warehouse</h3>
              <div className="space-y-2">
                {(selectedChallan as any).dispatchType === 'Warehouse Transfer' ? (
                  <DrawerField label="Destination Warehouse" value={selectedChallan.customer} />
                ) : (
                  <DrawerField label="Customer Name" value={selectedChallan.customer} />
                )}
                {(selectedChallan as any).dispatchType && (
                  <DrawerField label="Dispatch Type" value={(selectedChallan as any).dispatchType} />
                )}
                <DrawerField label="Source Warehouse" value={selectedChallan.sourceWarehouse} />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Product Summary</h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="py-2 px-3 font-semibold text-slate-600">Product Name</th>
                      <th className="py-2 px-3 font-semibold text-slate-600">Batch Number</th>
                      <th className="py-2 px-3 font-semibold text-slate-600 text-right">Quantity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedChallan.products.map((p, i) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 px-3 text-slate-800">{p.productName}</td>
                        <td className="py-2 px-3 text-slate-600">{p.batchNo}</td>
                        <td className="py-2 px-3 text-slate-900 font-medium text-right">{p.dispatchQty}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                      <td colSpan={2} className="py-2 px-3 text-right">Total Quantity:</td>
                      <td className="py-2 px-3 text-right text-violet-700">{selectedChallan.totalQty}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Transport Information</h3>
              <div className="space-y-2">
                <DrawerField label="Transporter" value={selectedChallan.transporter} />
                <DrawerField label="Vehicle Number" value={<span className="font-mono text-slate-700">{selectedChallan.vehicleNo}</span>} />
                <DrawerField label="Driver Name" value={selectedChallan.driverName || '—'} />
                <DrawerField label="Driver Mobile" value={selectedChallan.driverMobile || '—'} />
                {(selectedChallan as any).remarks && <DrawerField label="Remarks" value={(selectedChallan as any).remarks} />}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Audit Information</h3>
              <div className="space-y-2">
                <DrawerField label="Created By" value={selectedChallan.createdBy} />
                <DrawerField label="Created Date" value={formatDate(selectedChallan.createdDate)} />
                {(selectedChallan as any).updatedBy && <DrawerField label="Updated By" value={(selectedChallan as any).updatedBy} />}
                {(selectedChallan as any).updatedDate && <DrawerField label="Updated Date" value={formatDate((selectedChallan as any).updatedDate)} />}
              </div>
            </div>

            <div className="pt-6 border-t border-slate-100 flex justify-end gap-3">
              <ActionButton variant="secondary" onClick={() => setSelectedChallan(null)}>Close</ActionButton>
            </div>
          </div>
        )}
      </Drawer>

      {showCreateModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={handleBackdropClick}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-slate-900">
                Generate Transport Challan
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
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Challan Information</h3>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Challan Number</label>
                <input type="text" value={nextChallanNo} disabled className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500 font-mono" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Challan Date *</label>
                <input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2" />
              </div>
              <div className="md:col-span-2 relative">
                <label className="block text-sm font-medium mb-1">Dispatch Number *</label>
                {(() => {
                  const selectedDisplayLabel = activeDispatch
                    ? (activeDispatch.client ? `${activeDispatch.dispatchId} — ${activeDispatch.client}` : activeDispatch.dispatchId)
                    : '';
                  const query = dispatchSearch === selectedDisplayLabel ? '' : dispatchSearch.trim().toLowerCase();
                  const matchingDispatches = dispatches
                    .filter(d => (d.status || '').toUpperCase() !== 'CANCELLED')
                    .filter(d => {
                      if (!query) return true;
                      return (
                        (d.dispatchId || '').toLowerCase().includes(query) ||
                        (d.client || '').toLowerCase().includes(query) ||
                        (d.orderId || '').toLowerCase().includes(query) ||
                        (d.lrNumber || '').toLowerCase().includes(query) ||
                        (d.dispatchType || '').toLowerCase().includes(query) ||
                        (d.sourceWarehouse || '').toLowerCase().includes(query)
                      );
                    });

                  return (
                    <>
                      <div className="relative">
                        <input
                          type="text"
                          value={dispatchSearch}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDispatchSearch(val);
                            setShowDispatchDropdown(true);
                            if (!val.trim()) setSelectedDispatchNo('');
                          }}
                          onFocus={() => setShowDispatchDropdown(true)}
                          placeholder="Search by Dispatch No, Customer, Reference or LR..."
                          className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-violet-400"
                        />
                        <ChevronDown
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 cursor-pointer"
                          onClick={() => setShowDispatchDropdown(!showDispatchDropdown)}
                        />
                      </div>
                      {showDispatchDropdown && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setShowDispatchDropdown(false)} />
                          <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 flex flex-col overflow-y-auto p-1">
                            {matchingDispatches.map((d) => {
                              const typeLabel = d.dispatchType || 'Outward Stock';
                              const typePillClass =
                                typeLabel === 'Warehouse Transfer'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : typeLabel === 'Distributor Order'
                                    ? 'bg-violet-50 text-violet-700 border border-violet-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
                              const hasChallan = challans.some(
                                c => c.dispatchNo === d.dispatchId && c.status !== 'Cancelled'
                              );
                              const subParts = [
                                d.orderId ? `Ref: ${d.orderId}` : '',
                                d.sourceWarehouse ? `From: ${d.sourceWarehouse}` : '',
                                d.lrNumber ? `LR: ${d.lrNumber}` : '',
                                d.date ? formatDate(d.date) : '',
                                d.totalQuantity ? `${d.totalQuantity} units` : '',
                              ].filter(Boolean);

                              return (
                                <div
                                  key={d.dispatchId}
                                  className={`px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer rounded text-slate-700 flex items-center justify-between gap-2 ${
                                    selectedDispatchNo === d.dispatchId ? 'bg-violet-50/60' : ''
                                  }`}
                                  onClick={() => {
                                    setSelectedDispatchNo(d.dispatchId);
                                    setDispatchSearch(d.client ? `${d.dispatchId} — ${d.client}` : d.dispatchId);
                                    setShowDispatchDropdown(false);
                                  }}
                                >
                                  <div className="min-w-0">
                                    <div className="truncate">
                                      <span className="font-semibold text-slate-900">{d.dispatchId}</span>
                                      {d.client && <span className="text-slate-700"> — {d.client}</span>}
                                    </div>
                                    {subParts.length > 0 && (
                                      <span className="text-xs text-slate-500 block truncate mt-0.5">
                                        {subParts.join(' • ')}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {hasChallan && (
                                      <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                        Challan Exists
                                      </span>
                                    )}
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${typePillClass}`}>
                                      {typeLabel}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                            {matchingDispatches.length === 0 && (
                              <div className="px-3 py-2 text-sm text-slate-500 italic">No dispatches found</div>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  );
                })()}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Dispatch Date</label>
                <input type="text" value={activeDispatch?.date ? formatDate(activeDispatch.date) : ''} readOnly className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" placeholder="Auto-populated" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Dispatch Type</label>
                <input type="text" value={activeDispatch?.dispatchType || ''} readOnly className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" placeholder="Auto-populated" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">
                  {activeDispatch?.dispatchType === 'Warehouse Transfer' ? 'Destination Warehouse' : 'Customer'}
                </label>
                <input type="text" value={activeDispatch?.client || ''} readOnly className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" placeholder="Auto-populated" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Source Warehouse</label>
                <input type="text" value={activeDispatch?.sourceWarehouse || ''} readOnly className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-500" placeholder="Auto-populated" />
              </div>

              <div className="md:col-span-2 mt-4">
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Product Summary</h3>
                {activeDispatch ? (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="py-2 px-3 font-semibold text-slate-600">Product Name</th>
                          <th className="py-2 px-3 font-semibold text-slate-600">Batch Number</th>
                          <th className="py-2 px-3 font-semibold text-slate-600 text-right">Dispatch Quantity</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeDispatch.products.map((p: any, i: number) => (
                          <tr key={i} className="border-b border-slate-100 last:border-0">
                            <td className="py-2 px-3 text-slate-800">{p.productName}</td>
                            <td className="py-2 px-3 text-slate-600 font-mono text-xs">{p.batchNo}</td>
                            <td className="py-2 px-3 text-right font-medium text-slate-900">{p.dispatchQty}</td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                          <td colSpan={2} className="py-2 px-3 text-right">Total Summary:</td>
                          <td className="py-2 px-3 text-right text-lg text-violet-700">{activeDispatch.totalQuantity}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-500 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50">
                    Select a Dispatch Number to view product summary.
                  </div>
                )}
              </div>

              <div className="md:col-span-2 mt-4">
                <h3 className="text-sm font-semibold text-slate-700 border-b pb-2 mb-2">Transport Details</h3>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Transporter *</label>
                <input list="transporters" type="text" value={newTransporter} onChange={e => setNewTransporter(e.target.value)} placeholder="Enter Transporter" className="w-full border border-slate-200 rounded-lg px-3 py-2" />
                <datalist id="transporters">
                  <option value="Blue Dart" />
                  <option value="Delhivery" />
                  <option value="DTDC" />
                  <option value="VRL Logistics" />
                </datalist>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Vehicle Number *</label>
                <input type="text" value={newVehicle} onChange={e => setNewVehicle(e.target.value)} placeholder="e.g. MH-01-AB-1234" className="w-full border border-slate-200 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Driver Name *</label>
                <input 
                  type="text" 
                  value={newDriverName} 
                  onChange={e => {
                    const val = e.target.value.replace(/[^A-Za-z\s]/g, '');
                    setNewDriverName(val);
                  }} 
                  placeholder="e.g. John Doe" 
                  className="w-full border border-slate-200 rounded-lg px-3 py-2" 
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Driver Mobile *</label>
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
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Remarks</label>
                <textarea value={newRemarks} onChange={e => setNewRemarks(e.target.value)} placeholder="Optional (Max 250 characters)" maxLength={250} className="w-full border border-slate-200 rounded-lg px-3 py-2 h-20 resize-none"></textarea>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-slate-200">
              <ActionButton variant="secondary" onClick={() => setShowCreateModal(false)}>Cancel</ActionButton>
              <ActionButton onClick={handleGenerateChallan}>Generate Challan</ActionButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}