import { useState, useRef, useEffect, useMemo } from 'react';
import { Download, Filter, Eye, ChevronDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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

// Import services to fetch live entries from backend DB
import { productService } from "../../services/productService";
import { schemeService } from "../../services/schemeService";
import { distributorStockService, type DistributorStockRecord } from "../../services/distributorStockService";
import { retailerMasterService } from "../../services/retailerMasterService";
import authService from "../../services/authService";

interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  brand: string;
  packSize: string;
  baseUnit: string;
  unitsPerPack: string;
  mrp: string;
  ptr: string;
  scheme: string | null;
  stock: string;
  status: 'Available' | 'Low Stock' | 'Out Of Stock';
  schemeType?: string;
  schemeValidFrom?: string;
  schemeValidTo?: string;
  schemeDescription?: string;
  distributorCode?: string;
  distributorName?: string;
  inventoryRecordId?: string;
  productId?: string;
  batchNumber?: string;
  warehouseCode?: string;
}

export default function ProductCatalog() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [distributorFilter, setDistributorFilter] = useState('');
  
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [assignedDistributors, setAssignedDistributors] = useState<{ code: string; name: string }[]>([]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load product catalog directly from Product Master and merge with active schemes & stock
  useEffect(() => {
    const fetchCatalogData = async () => {
      try {
        setIsLoading(true);

        // 1. Resolve assigned distributors for this retailer from backend
        const refreshedUser = await authService.refreshCurrentUser().catch(() => null);
        const user = refreshedUser || authService.getCurrentUser();
        let resolvedDistributors: { code: string; name: string }[] = [];

        const userEmail = String(user?.email || '').trim().toLowerCase();
        const userName = String(user?.fullName || (user as any)?.name || '').trim().toLowerCase();
        const userCode = String((user as any)?.linkedRetailerCode || user?.employeeCode || '').trim().toLowerCase();
        const isDemoArun = userEmail === 'retailer@pharmaerp.com' || userCode === 'ret-001' || userName.includes('arun patel');

        if (user) {
          try {
            const retailerMasterList = await retailerMasterService.fetchFromApi();
            const retailerRecord = retailerMasterList.find((r: any) =>
              (userCode && String(r.code || '').trim().toLowerCase() === userCode) ||
              (userEmail && String(r.emailAddress || '').trim().toLowerCase() === userEmail) ||
              (userName && String(r.name || '').trim().toLowerCase() === userName) ||
              (user.id && String(r.id) === String(user.id))
            );

            if (retailerRecord && Array.isArray(retailerRecord.assignedDistributors) && retailerRecord.assignedDistributors.length > 0) {
              resolvedDistributors = retailerRecord.assignedDistributors.map((d: any) => {
                if (typeof d === 'string') return { code: d, name: d };
                return { code: d.code || d.id || '', name: d.name || 'Assigned Distributor' };
              });
            }
          } catch (e) {
            console.warn("Could not fetch retailer master for catalog:", e);
          }

          if (resolvedDistributors.length === 0 && isDemoArun) {
            resolvedDistributors = [{ code: 'DIST-001', name: 'Metro Pharma Distributors' }];
          } else if (resolvedDistributors.length === 0) {
            const distCode = user.linkedDistributorCode || (user as any).distributorCode || '';
            if (distCode) {
              resolvedDistributors = [{ code: distCode, name: 'Linked Distributor' }];
            }
          }
        } else {
          resolvedDistributors = [{ code: 'DIST-001', name: 'Metro Pharma Distributors' }];
        }
        
        // 2. Fetch linked distributor stock, product metadata, and schemes from backend DB
        const [rawProducts, distStockRows, schemes] = await Promise.all([
          productService.loadProducts().catch(() => []),
          distributorStockService.loadDistributorStock().catch(() => [] as DistributorStockRecord[]),
          schemeService.getAll().catch(() => []),
        ]);

        // Filter to products present in linked distributor stock and enabled for retailer visibility
        const assignedCodes = new Set(
          resolvedDistributors.map(d => String(d.code || '').trim().toLowerCase()).filter(Boolean)
        );
        const hasAssignedMatch = assignedCodes.size > 0 && distStockRows.some(
          ds => assignedCodes.has(String(ds.stockistCode || '').trim().toLowerCase())
        );

        const scopedDistStock = distStockRows.filter((ds) => {
          if (ds.isAvailableForOrdering === false) return false;
          if (hasAssignedMatch) {
            return assignedCodes.has(String(ds.stockistCode || '').trim().toLowerCase());
          }
          return true;
        });

        // Update assigned distributors list from actual distributor stock records
        const distMap = new Map<string, { code: string; name: string }>();
        scopedDistStock.forEach((ds) => {
          const code = ds.stockistCode || `DIST-${ds.stockistId}`;
          if (!distMap.has(code)) {
            distMap.set(code, { code, name: ds.stockistName || 'Linked Distributor' });
          }
        });
        setAssignedDistributors(
          distMap.size > 0 ? Array.from(distMap.values()) : resolvedDistributors
        );

        const productByCode = new Map<string, any>();
        const productById = new Map<number, any>();
        (rawProducts || []).forEach((p: any) => {
          if (p.code) productByCode.set(String(p.code).trim().toUpperCase(), p);
          if (p.id) productById.set(Number(p.id), p);
        });

        // Group distributor stock by (distributor, product) so every product in distributor stock shows once with summed quantity
        const groupedStock = new Map<string, {
          ds: DistributorStockRecord;
          totalQty: number;
          batches: string[];
        }>();

        scopedDistStock.forEach((ds) => {
          const distKey = ds.stockistCode || String(ds.stockistId || '');
          const prodKey = (ds.productCode || '').trim().toUpperCase() || String(ds.productId);
          const key = `${distKey}__${prodKey}`;
          const existing = groupedStock.get(key);
          const qty = Math.max(0, Number(ds.availableQty) || 0);

          if (existing) {
            existing.totalQty += qty;
            if (ds.batchNo && ds.batchNo !== '—' && !existing.batches.includes(ds.batchNo)) {
              existing.batches.push(ds.batchNo);
            }
          } else {
            groupedStock.set(key, {
              ds,
              totalQty: qty,
              batches: ds.batchNo && ds.batchNo !== '—' ? [ds.batchNo] : [],
            });
          }
        });

        const mappedProducts: Product[] = [];

        groupedStock.forEach(({ ds, totalQty, batches }) => {
          const product =
            productByCode.get(String(ds.productCode || '').trim().toUpperCase()) ||
            productById.get(Number(ds.productId));

          if (product && product.status && product.status !== 'Active' && product.status !== 'Published') {
            return;
          }

          const availStock = totalQty;
          const lowLimit = ds.reorderLevel || (product?.reorderLevel ? parseInt(product.reorderLevel, 10) : 50);
          let computedStatus: Product['status'] = 'Available';
          if (availStock <= 0) {
            computedStatus = 'Out Of Stock';
          } else if (availStock <= lowLimit) {
            computedStatus = 'Low Stock';
          }

          const prodCode = ds.productCode || product?.code || 'N/A';
          const prodCategory = (ds.category && ds.category !== 'General') ? ds.category : (product?.category || ds.category || 'General');

          // Find active scheme applicable to product
          const linkedScheme = schemes?.find((s: any) => {
            const isLinked =
              (s.productId !== undefined && Number(s.productId) === Number(ds.productId)) ||
              (product?.scheme && (s.id === product.scheme || s.name === product.scheme || s.schemeCode === product.scheme)) ||
              (s.applicableTo === 'Product' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(prodCode)) ||
              (s.applicableTo === 'Category' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(prodCategory)) ||
              s.applicableTo === 'All Products' ||
              s.applicableSelection === prodCode;
            if (!isLinked) return false;
            if (s.status && s.status !== 'Active') return false;

            const today = new Date();
            today.setHours(0, 0, 0, 0);
            if (s.validFrom) {
              const fromDate = new Date(s.validFrom);
              fromDate.setHours(0, 0, 0, 0);
              if (today < fromDate) return false;
            }
            if (s.validTo) {
              const toDate = new Date(s.validTo);
              toDate.setHours(23, 59, 59, 999);
              if (today > toDate) return false;
            }
            return true;
          });

          const ptrNum =
            (ds.ptr > 0 ? ds.ptr : 0) ||
            parseFloat(product?.ptr || product?.sellingPrice || '') ||
            (ds.mrp > 0 ? ds.mrp * 0.8 : 0) ||
            (parseFloat(product?.mrp || '0') * 0.8) ||
            0;
          const mrpNum =
            (ds.mrp > 0 ? ds.mrp : 0) ||
            parseFloat(product?.mrp || '0') ||
            (ptrNum * 1.25);

          const packSize =
            (ds.packType && ds.packType !== 'Pack')
              ? ds.packType
              : product?.packingType
                ? `${product.packingType} (${product.unitsPerPack || 10}s)`
                : `${product?.unitsPerPack || 10} Units`;

          mappedProducts.push({
            id: ds.id || String(ds.productId),
            code: prodCode,
            name: ds.productName || product?.name || 'Unnamed Product',
            category: prodCategory,
            brand: product?.brandName || product?.manufacturer || 'General Pharma',
            packSize,
            baseUnit: product?.packingType || 'Pack',
            unitsPerPack: String(product?.unitsPerPack || '10'),
            mrp: `₹ ${mrpNum.toFixed(2)}`,
            ptr: `₹ ${ptrNum.toFixed(2)}`,
            scheme: linkedScheme ? linkedScheme.name : (product?.scheme && product.scheme !== 'No Scheme' ? product.scheme : null),
            stock: `${availStock.toLocaleString()} Units`,
            status: computedStatus,
            schemeType: linkedScheme?.type || 'N/A',
            schemeValidFrom: linkedScheme?.validFrom || 'N/A',
            schemeValidTo: linkedScheme?.validTo || 'N/A',
            schemeDescription: linkedScheme?.remarks || linkedScheme?.description || 'No promotional conditions found.',
            distributorCode: ds.stockistCode || resolvedDistributors[0]?.code || '',
            distributorName: ds.stockistName || resolvedDistributors[0]?.name || 'Linked Distributor',
            inventoryRecordId: ds.id,
            productId: String(ds.productId || product?.id || ''),
            batchNumber: batches.length > 0 ? batches.join(', ') : (ds.batchNo || '—'),
            warehouseCode: ds.stockistCode || ''
          });
        });

        // Sort products by Category, Product Name
        mappedProducts.sort((a, b) => {
          const catA = a.category || '';
          const catB = b.category || '';
          const catCompare = catA.localeCompare(catB);
          if (catCompare !== 0) return catCompare;

          const nameA = a.name || '';
          const nameB = b.name || '';
          return nameA.localeCompare(nameB);
        });

        setProducts(mappedProducts);
      } catch (error) {
        console.error("Error loading product catalog:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchCatalogData();
  }, []);

  const dynamicCategories = useMemo(() => {
    const unique = new Set(products.map(p => p.category).filter(Boolean));
    return Array.from(unique).map(cat => ({ label: cat, value: cat }));
  }, [products]);

  const filteredData = useMemo(() => {
    return products.filter((item) => {
      const searchStr = search.toLowerCase();
      const matchSearch = item.name.toLowerCase().includes(searchStr) || item.code.toLowerCase().includes(searchStr);
      const matchCategory = categoryFilter ? item.category === categoryFilter : true;
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      const matchDistributor = distributorFilter ? item.distributorCode === distributorFilter : true;
      return matchSearch && matchCategory && matchStatus && matchDistributor;
    });
  }, [search, categoryFilter, statusFilter, distributorFilter, products]);

  const getStatusVariant = (status: string): BadgeVariant => {
    if (status === 'Available') return 'success';
    if (status === 'Low Stock') return 'warning';
    return 'danger';
  };

  const columns = useMemo<Column<Product>[]>(() => {
    return [
      { key: 'code', label: 'code', render: (row) => <span className="font-semibold text-slate-700">{row.code}</span> },
      { 
        key: 'name', 
        label: 'name', 
        render: (row) => (
          <div>
            <span className="font-semibold text-slate-900 block">{row.name}</span>
            {assignedDistributors.length > 1 && row.distributorName && (
              <span className="text-[10px] text-violet-700 font-bold bg-violet-50 px-1.5 py-0.5 rounded mt-0.5 inline-block">
                Distributor: {row.distributorName}
              </span>
            )}
          </div>
        )
      },
      { key: 'category', label: 'category', render: (row) => <span className="text-slate-600">{row.category}</span> },
      { key: 'packSize', label: 'packSize', render: (row) => <span className="text-slate-600">{row.packSize}</span> },
      { key: 'ptr', label: 'ptr', render: (row) => <span className="font-bold text-violet-700">{row.ptr}</span> },
      { key: 'scheme', label: 'scheme', render: (row) => row.scheme ? <span className="text-emerald-600 font-medium">{row.scheme}</span> : <Badge variant="neutral">No Active Scheme</Badge> },
      { key: 'stock', label: 'stock', render: (row) => <span className="font-medium text-slate-800">{row.stock}</span> },
      { key: 'status', label: 'status', render: (row) => <Badge variant={getStatusVariant(row.status)}>{row.status}</Badge> },
      {
        key: 'actions',
        label: 'Actions',
        render: (row) => (
          <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
            <button onClick={() => setSelectedProduct(row)} className="text-slate-400 hover:text-[#163c78] transition-colors p-1" title="View Details">
              <Eye className="w-4 h-4" />
            </button>
          </div>
        )
      }
    ];
  }, [assignedDistributors]);

  const getExportData = () => {
    return filteredData.map(item => ({
      'Product Code': item.code,
      'Product Name': item.name,
      'Category': item.category,
      'Pack Size': item.packSize,
      'PTR': item.ptr,
      'Active Scheme': item.scheme || 'No Active Scheme',
      
      'Available Stock': item.stock,
      'Status': item.status,
      ...(assignedDistributors.length > 1 ? {
        'Distributor Code': item.distributorCode || '',
        'Distributor Name': item.distributorName || ''
      } : {})
    }));
  };

  const handleExportExcel = () => {
    const data = getExportData();
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Product_Catalog");
    XLSX.writeFile(wb, "Product_Catalog.xlsx");
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const data = getExportData();
    const ws = XLSX.utils.json_to_sheet(data);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Product_Catalog.csv";
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const handleExportPDF = () => {
    const data = getExportData();
    if (data.length === 0) return;
    const doc = new jsPDF('landscape');
    const headers = Object.keys(data[0] || {});
    const body = data.map(obj => headers.map(header => (obj as any)[header]));
    
    doc.text("Product Catalog", 14, 15);
    autoTable(doc, {
      startY: 20,
      head: [headers],
      body: body,
      theme: 'striped',
      headStyles: { fillColor: [124, 58, 237] },
      styles: { fontSize: 8 }
    });
    doc.save("Product_Catalog.pdf");
    setShowExportMenu(false);
  };

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Product Browsing"
        subtitle="Browse available products from your linked distributor, view active schemes, and check stock availability."
        actions={
          <div className="relative inline-block text-left" ref={exportMenuRef}>
            <ActionButton 
              variant="secondary" 
              icon={<Download className="w-4 h-4" />}
              onClick={() => setShowExportMenu(!showExportMenu)}
            >
              Download Price List <ChevronDown className="w-3 h-3 ml-1" />
            </ActionButton>
            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                <div className="py-1" role="menu" aria-orientation="vertical">
                  <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export Excel (.xlsx)</button>
                  <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export CSV (.csv)</button>
                  <button onClick={handleExportPDF} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export PDF (.pdf)</button>
                </div>
              </div>
            )}
          </div>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search product name or code..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        {assignedDistributors.length > 1 && (
          <SelectFilter
            value={distributorFilter}
            onChange={setDistributorFilter}
            options={assignedDistributors.map(d => ({ label: d.name, value: d.code }))}
            placeholder="All Assigned Distributors"
          />
        )}
        <SelectFilter
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={dynamicCategories}
          placeholder="All Categories"
        />
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Available', value: 'Available' },
            { label: 'Low Stock', value: 'Low Stock' },
            { label: 'Out Of Stock', value: 'Out Of Stock' },
          ]}
          placeholder="All Status"
        />
      </FilterBar>

      <TableCard>
        {isLoading ? (
          <div className="p-12 text-center text-slate-500 font-medium animate-pulse">
            Synchronizing live catalog indexes...
          </div>
        ) : (
          <div className="[&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
            <DataTable
              columns={columns}
              data={filteredData}
              emptyMessage="No products found matching your search or filters."
            />
          </div>
        )}
      </TableCard>

      <Drawer
        open={!!selectedProduct}
        onClose={() => setSelectedProduct(null)}
        title="Product Details"
      >
        {selectedProduct && (
          <div className="space-y-6 pb-20">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Product Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Product Code" value={<span className="font-semibold text-slate-900">{selectedProduct.code}</span>} />
                <DrawerField label="Product Name" value={selectedProduct.name} />
                <DrawerField label="Category" value={selectedProduct.category} />
                <DrawerField label="Brand" value={selectedProduct.brand} />
              </div>
            </div>

            {assignedDistributors.length > 1 && selectedProduct.distributorCode && (
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3 font-semibold">Distributor Details</h3>
                <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                  <DrawerField label="Distributor Code" value={selectedProduct.distributorCode} />
                  <DrawerField label="Distributor Name" value={selectedProduct.distributorName || 'N/A'} />
                </div>
              </div>
            )}

            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Pricing</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="MRP" value={selectedProduct.mrp} />
                <DrawerField label="PTR" value={<span className="font-bold text-violet-700">{selectedProduct.ptr}</span>} />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Packaging</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Base Unit" value={selectedProduct.baseUnit} />
                <DrawerField label="Pack Size" value={selectedProduct.packSize} />
                <DrawerField label="Units Per Pack" value={selectedProduct.unitsPerPack} />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Stock Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Available Stock" value={<span className="font-medium text-slate-800">{selectedProduct.stock}</span>} />
                <DrawerField label="Stock Status" value={<Badge variant={getStatusVariant(selectedProduct.status)}>{selectedProduct.status}</Badge>} />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Active Schemes</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Scheme Name" value={selectedProduct.scheme ? <span className="font-medium text-emerald-600">{selectedProduct.scheme}</span> : <span className="text-slate-500 font-medium">No Active Scheme</span>} />
                {selectedProduct.scheme && (
                  <>
                    <DrawerField label="Scheme Type" value={selectedProduct.schemeType} />
                    <DrawerField label="Valid From" value={selectedProduct.schemeValidFrom} />
                    <DrawerField label="Valid To" value={selectedProduct.schemeValidTo} />
                    <DrawerField label="Conditions" value={<span className="text-xs text-slate-600 block mt-1">{selectedProduct.schemeDescription}</span>} />
                  </>
                )}
              </div>
            </div>
            
          </div>
        )}
      </Drawer>

    </div>
  );
}