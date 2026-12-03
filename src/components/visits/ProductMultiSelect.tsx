import { useState, useEffect, useRef, useMemo } from 'react';
import { ChevronDown, Search, X, Check, Plus } from 'lucide-react';
import { productService, type Product } from '../../services/productService';

interface ProductMultiSelectProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function ProductMultiSelect({
  value,
  onChange,
  placeholder = 'Select products from catalog...',
}: ProductMultiSelectProps) {
  const [products, setProducts] = useState<Product[]>(() => productService.getProducts());
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    productService
      .loadProducts()
      .then((loaded) => {
        if (!mounted || !Array.isArray(loaded)) return;
        const active = loaded.filter((p) => !p.status || p.status === 'Active');
        setProducts(active.length > 0 ? active : loaded);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectedItems = useMemo(
    () =>
      String(value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [value]
  );

  const selectedSet = useMemo(
    () => new Set(selectedItems.map((item) => item.toLowerCase())),
    [selectedItems]
  );

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.brandName || '').toLowerCase().includes(q) ||
        (p.genericName || '').toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q)
    );
  }, [products, searchTerm]);

  const toggleProduct = (productName: string) => {
    const lower = productName.trim().toLowerCase();
    const exists = selectedItems.some((item) => item.toLowerCase() === lower);
    const updated = exists
      ? selectedItems.filter((item) => item.toLowerCase() !== lower)
      : [...selectedItems, productName.trim()];
    onChange(updated.join(', '));
  };

  const removeProduct = (productName: string) => {
    const lower = productName.trim().toLowerCase();
    onChange(selectedItems.filter((item) => item.toLowerCase() !== lower).join(', '));
  };

  const trimmedSearch = searchTerm.trim();
  const hasExactMatch = useMemo(() => {
    if (!trimmedSearch) return true;
    const lower = trimmedSearch.toLowerCase();
    return (
      products.some((p) => p.name.toLowerCase() === lower) ||
      selectedSet.has(lower)
    );
  }, [products, selectedSet, trimmedSearch]);

  return (
    <div ref={containerRef} className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }
        }}
        className={`w-full min-h-[40px] px-3 py-1.5 border rounded-lg text-sm bg-white flex items-center justify-between gap-2 cursor-pointer transition-colors ${
          isOpen ? 'border-violet-500 ring-2 ring-violet-500/10' : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          {selectedItems.length === 0 ? (
            <span className="text-slate-400 py-0.5">{placeholder}</span>
          ) : (
            selectedItems.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-violet-50 text-violet-800 border border-violet-200"
              >
                <span className="max-w-[180px] truncate">{item}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeProduct(item);
                  }}
                  className="text-violet-500 hover:text-violet-800 focus:outline-none"
                  title={`Remove ${item}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </div>

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50/70 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="Search products by name, brand or code..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-violet-500"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
              <span>
                {loading
                  ? 'Loading products...'
                  : `${products.length} product(s) available • ${selectedItems.length} selected`}
              </span>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange('');
                  }}
                  className="text-rose-600 hover:text-rose-700 font-medium"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
            {filteredProducts.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                No matching products found.
              </div>
            ) : (
              filteredProducts.map((product) => {
                const isSelected = selectedSet.has(product.name.toLowerCase());
                const meta = [product.code, product.brandName || product.genericName]
                  .filter(Boolean)
                  .join(' • ');
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleProduct(product.name);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-start gap-2.5 text-sm transition-colors ${
                      isSelected ? 'bg-violet-50/70 hover:bg-violet-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#163c78] border-[#163c78] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-800 truncate">{product.name}</div>
                      {meta && <div className="text-[11px] text-slate-400 truncate">{meta}</div>}
                    </div>
                  </button>
                );
              })
            )}

            {!hasExactMatch && trimmedSearch && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleProduct(trimmedSearch);
                  setSearchTerm('');
                }}
                className="w-full px-3 py-2 text-left text-xs font-medium text-[#163c78] bg-blue-50/60 hover:bg-blue-50 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add "{trimmedSearch}"
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
