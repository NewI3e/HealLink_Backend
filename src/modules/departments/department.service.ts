import { departments, type Department } from './department.modeles.js';

const getAllDepartments = (): Department[] => {
  return departments;
};

export const DepartmentService = {
  getAllDepartments,
};
