const LEGACY_MOCK_INVOICE_IDS = new Set([
  'PUR-INV-2023-001',
  'PUR-INV-2023-002',
  'SAL-INV-2023-001',
  'SAL-INV-2023-002',
  'SAL-INV-2023-003',
]);

export const seedInvoices = () => {
  const existing = localStorage.getItem('pharma_erp_invoices');
  if (!existing) return;

  try {
    const parsed = JSON.parse(existing);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.filter((i: any) => !LEGACY_MOCK_INVOICE_IDS.has(i?.invoiceNo));
      if (cleaned.length !== parsed.length) {
        localStorage.setItem('pharma_erp_invoices', JSON.stringify(cleaned));
      }
    }
  } catch (e) {}
};
