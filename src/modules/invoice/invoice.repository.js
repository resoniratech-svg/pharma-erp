const prisma =
  require("../../config/db");

const createInvoiceRepo =
  async (data) => {

    return prisma.invoice.create({
      data,
      include: {
        retailer: true,
        stockist: true,
        invoiceItems: true,
      },
    });

  };

const getInvoicesRepo =
  async () => {

    return prisma.invoice.findMany({
      orderBy: { id: 'desc' },
      include: {
        retailer: true,
        stockist: true,
        invoiceItems: {
          include: {
            product: true,
          },
        },
      },
    });

  };

const getInvoiceByIdRepo =
  async (id) => {

    return prisma.invoice.findUnique({
      where: { id },

      include: {
        retailer: true,
        stockist: true,

        invoiceItems: {
          include: {
            product: true,
          },
        },
      },
    });

  };

const updateInvoiceRepo =
  async (id, data) => {

    return prisma.invoice.update({
      where: { id },
      data,
      include: {
        retailer: true,
        stockist: true,
        invoiceItems: true,
      },
    });

  };

const deleteInvoiceRepo =
  async (id) => {

    return prisma.invoice.delete({
      where: { id },
    });

  };

module.exports = {
  createInvoiceRepo,
  getInvoicesRepo,
  getInvoiceByIdRepo,
  updateInvoiceRepo,
  deleteInvoiceRepo,
};