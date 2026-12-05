const {
  createCompanyWithAdmin,
  getAllCompanies: repoGetAllCompanies,
  deleteCompany: repoDeleteCompany,
  getCompanyFeatures: repoGetCompanyFeatures,
} = require("./company.repository");

const createCompany = async (data) => {
  return createCompanyWithAdmin(data);
};

const getAllCompanies = async () => {
  return repoGetAllCompanies();
};

const deleteCompany = async (id) => {
  return repoDeleteCompany(id);
};

const getCompanyFeatures = async (companyId) => {
  return repoGetCompanyFeatures(companyId);
};

const updateCompanySubscription = async (companyId, data) => {
  const repo = require('./company.repository');
  return repo.updateCompanySubscription(companyId, data);
};

const updateCompanyModules = async (companyId, modules) => {
  const repo = require('./company.repository');
  return repo.updateCompanyModules(companyId, modules);
};


module.exports = {
  createCompany,
  getAllCompanies,
  deleteCompany,
  getCompanyFeatures,
  updateCompanyModules,
  updateCompanySubscription,
};