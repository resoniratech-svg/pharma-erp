const express = require("express");

const router = express.Router();
const authMiddleware = require("../../middlewares/authMiddleware");

const {
  assign,
  getCompanyPermissions,
  saveRolePermissions,
  getRolePermissions,
} = require("./permission.controller");

router.get("/", authMiddleware, getRolePermissions);
router.post("/", authMiddleware, saveRolePermissions);

router.post(
  "/assign",
  assign
);

router.get(
  "/company/:companyId",
  getCompanyPermissions
);

module.exports = router;