const {
  findAllUsers,
  findUserById,
  updateUserById,
  softDeleteUser,
} = require("./user.repository");

const getAllUsers = async (requestingUser = null) => {
  return findAllUsers(requestingUser);
};

const getSingleUser = async (id, requestingUser = null) => {
  return findUserById(id, requestingUser);
};

const updateSingleUser = async (id, data, requestingUser = null) => {
  return updateUserById(id, data, requestingUser);
};

const deleteSingleUser = async (id, requestingUser = null) => {
  return softDeleteUser(id, requestingUser);
};

module.exports = {
  getAllUsers,
  getSingleUser,
  updateSingleUser,
  deleteSingleUser,
};