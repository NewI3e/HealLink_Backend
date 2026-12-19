import { isValidObjectId } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { DepartmentModel, type Department } from './department.modeles.js';

interface CreateDepartmentInput {
  departmentCode: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  isActive?: boolean;
}

const getAllDepartments = async (): Promise<Department[]> => {
  return DepartmentModel.find().sort({ createdAt: 1 });
};

const createDepartment = async (
  payload: CreateDepartmentInput,
): Promise<Department> => {
  const { departmentCode, name, slug, description, icon, isActive } = payload;

  if (!departmentCode || !name || !slug) {
    throw new AppError(400, 'departmentCode, name and slug are required');
  }

  const duplicate = await DepartmentModel.findOne({
    $or: [
      { slug: slug.toLowerCase() },
      { departmentCode: departmentCode.toUpperCase() },
    ],
  });

  if (duplicate) {
    throw new AppError(409, 'Department with this slug or code already exists');
  }

  return DepartmentModel.create({
    departmentCode,
    name,
    slug,
    description,
    icon,
    isActive,
  });
};

const insertManyDepartments = async (
  payload: CreateDepartmentInput[],
): Promise<Department[]> => {
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new AppError(400, 'Departments must be a non-empty array');
  }

  const normalized = payload.map((item, index) => {
    const { departmentCode, name, slug, description, icon, isActive } = item;

    if (!departmentCode || !name || !slug) {
      throw new AppError(
        400,
        `Item at index ${index}: departmentCode, name and slug are required`,
      );
    }

    return {
      departmentCode: departmentCode.toUpperCase(),
      name,
      slug: slug.toLowerCase(),
      description,
      icon,
      isActive,
    };
  });

  const seenSlugs = new Set<string>();
  const seenCodes = new Set<string>();

  for (const item of normalized) {
    if (seenSlugs.has(item.slug) || seenCodes.has(item.departmentCode)) {
      throw new AppError(
        409,
        'Duplicate slug or departmentCode found in request payload',
      );
    }
    seenSlugs.add(item.slug);
    seenCodes.add(item.departmentCode);
  }

  const existing = await DepartmentModel.findOne({
    $or: [
      { slug: { $in: [...seenSlugs] } },
      { departmentCode: { $in: [...seenCodes] } },
    ],
  });

  if (existing) {
    throw new AppError(
      409,
      `Department with slug "${existing.slug}" or code "${existing.departmentCode}" already exists`,
    );
  }

  const created = await DepartmentModel.insertMany(normalized);
  return created as unknown as Department[];
};

const getDepartmentById = async (id: string): Promise<Department> => {
  if (!isValidObjectId(id)) {
    throw new AppError(400, 'Invalid department id');
  }

  const department = await DepartmentModel.findById(id);

  if (!department) {
    throw new AppError(404, 'Department not found');
  }

  return department;
};

export const DepartmentService = {
  getAllDepartments,
  createDepartment,
  insertManyDepartments,
  getDepartmentById,
};
